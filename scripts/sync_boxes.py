#!/usr/bin/env python3
"""Sync OSCP-like boxes from LainKusanagi's official Google Sheet into data/boxes.json.

Sources:
  - Canonical list: LainKusanagi's OSCP-like machines
    https://docs.google.com/spreadsheets/d/18weuz_Eeynr6sXFQ87Cd5F0slOj9Z6rt/edit?gid=487240997
  - Difficulty ratings (primary): Jubba402's fork with text difficulty ratings
    https://docs.google.com/spreadsheets/d/13YoNQuY6HC5ot-lZiX2tY9pR5mvwnp3xV6lHs78DlqQ/edit?gid=878934599
  - Difficulty ratings (fallback): Blue Pho3nix's tracker color-coding
    https://docs.google.com/spreadsheets/d/1rIW2d6zdN_Xjvy-EaMq-4-3CaqGTmn-6wE9CfFJtB9E/edit?gid=0

Usage:
  python3 scripts/sync_boxes.py
"""

from __future__ import annotations

import csv
import io
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT_PATH = ROOT / "data" / "boxes.json"

LAIN_SHEET_ID = "18weuz_Eeynr6sXFQ87Cd5F0slOj9Z6rt"
LAIN_GID = "487240997"

JUBBA_SHEET_ID = "13YoNQuY6HC5ot-lZiX2tY9pR5mvwnp3xV6lHs78DlqQ"
JUBBA_GID = "878934599"

REF_SHEET_ID = "1rIW2d6zdN_Xjvy-EaMq-4-3CaqGTmn-6wE9CfFJtB9E"

PLATFORMS = {
    "Hack The Box": {
        "slug": "htb",
        "url": "https://app.hackthebox.com/machines",
        "headers": ["hackthebox"],
    },
    "Hack Smarter Labs": {
        "slug": "hack-smarter",
        "url": "https://www.hacksmarter.org",
        "headers": ["hack smarter labs"],
    },
    "Proving Grounds Practice": {
        "slug": "pg-practice",
        "url": "https://portal.offsec.com/labs/practice",
        "headers": ["proving grounds practice"],
    },
    "Proving Grounds Play": {
        "slug": "pg-play",
        "url": "https://portal.offsec.com/labs/play",
        "headers": ["proving grounds play"],
    },
    "VulnLab / HackTheBox": {
        "slug": "vulnlab",
        "url": "https://www.vulnlab.com",
        "headers": ["vulnlab / hackthebox", "vulnlab"],
    },
    "Hacker Blueprint": {
        "slug": "hacker-blueprint",
        "url": "https://www.hackerblueprint.com",
        "headers": ["hacker blueprint"],
    },
}

EXCLUDED_HEADERS = (
    "virtual hacking labs",
    "tryhackme",
)

# Sub-section headers inside columns that should tag following boxes rather than
# being parsed as boxes themselves.
TAG_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"^assumed breach", re.I), "Assumed Breach"),
    (re.compile(r"^prolabs?:", re.I), "ProLabs"),
    (re.compile(r"^ranges?:", re.I), "Range"),
    (re.compile(r"^chains?:", re.I), "Chain"),
    (re.compile(r"^priv esc not in scope", re.I), "Priv Esc not in scope"),
    (re.compile(r"^aws\s*\(", re.I), "AWS (Not in exam)"),
    (re.compile(r"^treat it like a small network", re.I), "Small Network"),
]

# Non-box noise markers (e.g. changelog block) that end a column section.
STOP_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"^update:", re.I),
    re.compile(r"^\d{1,2}/\d{1,2}/\d{2,4}\b"),
]

CATEGORY_MAP = {
    "linux": "Linux",
    "windows": "Windows",
    "active directory and networks": "Active Directory",
    "active directory": "Active Directory",
    "windows active directory": "Active Directory",
    "assumed breach active directory chains": "Active Directory",
    "priv esc not in scope:": "Active Directory",
}


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "oscp-tracker-sync/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def fetch_csv(sheet_id: str, gid: str) -> list[list[str]]:
    url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/export?format=csv&gid={gid}"
    text = fetch_bytes(url).decode("utf-8", errors="replace")
    return list(csv.reader(io.StringIO(text)))


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s


def normalize_name(name: str) -> str:
    """Normalize a box name for cross-sheet difficulty matching."""
    cleaned = re.sub(r"\s*\([^)]*\)", "", name)
    cleaned = re.sub(r"[^a-z0-9]+", "", cleaned.lower())
    return cleaned


def normalize_difficulty(raw: str) -> str:
    val = raw.strip().lower()
    if val in ("very easy", "easy"):
        return "Easy"
    if val in ("medium", "intermediate"):
        return "Medium"
    if val in ("hard", "very hard", "insane"):
        return "Hard"
    return "Unranked"


def match_platform_header(cell: str) -> str | None:
    low = cell.strip().lower()
    if not low:
        return None
    for excluded in EXCLUDED_HEADERS:
        if low.startswith(excluded):
            return "__EXCLUDED__"
    for canonical, meta in PLATFORMS.items():
        if low in meta["headers"]:
            return canonical
    return None


def parse_jubba_difficulties() -> dict[str, str]:
    """Extract {normalized_box_name: difficulty} from Jubba402's fork."""
    rows = fetch_csv(JUBBA_SHEET_ID, JUBBA_GID)
    diff_re = re.compile(
        r"^(.+?)\s*-\s*(Very Easy|Easy|Medium|Intermediate|Hard|Very Hard|Insane)\s*$",
        re.I,
    )
    ratings: dict[str, str] = {}
    for row in rows:
        for cell in row:
            text = cell.strip()
            m = diff_re.match(text)
            if m:
                box_name, diff = m.group(1).strip(), m.group(2).strip()
                key = normalize_name(box_name)
                if key:
                    ratings[key] = normalize_difficulty(diff)
    return ratings


def parse_ref_tracker_difficulties() -> dict[str, str]:
    """Extract {normalized_box_name: difficulty} from Blue Pho3nix's XLSX fill colors."""
    url = f"https://docs.google.com/spreadsheets/d/{REF_SHEET_ID}/export?format=xlsx"
    raw = fetch_bytes(url)
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}

    # Legend colors observed in Blue Pho3nix's sheet
    color_to_diff = {
        "FFF3F3F3": "Easy",
        "FFCCCCCC": "Medium",
        "FFD9D9D9": "Medium",
        "FF434343": "Hard",
        "FFCFE2F3": "Unranked",
    }

    ratings: dict[str, str] = {}
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            ss_root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in ss_root.findall("s:si", ns):
                shared_strings.append("".join(t.text or "" for t in si.findall(".//s:t", ns)))

        styles = ET.fromstring(z.read("xl/styles.xml"))
        fills: list[str | None] = []
        for fill in styles.findall(".//s:fills/s:fill", ns):
            pf = fill.find("s:patternFill", ns)
            fg = pf.find("s:fgColor", ns) if pf is not None else None
            fills.append(fg.attrib.get("rgb") if fg is not None else None)

        xfs: list[str | None] = []
        for xf in styles.findall(".//s:cellXfs/s:xf", ns):
            fid = int(xf.attrib.get("fillId", 0))
            xfs.append(fills[fid] if fid < len(fills) else None)

        sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        for c in sheet.findall(".//s:c", ns):
            ref = c.attrib.get("r", "")
            if not re.match(r"^B\d+$", ref):
                continue
            s_idx = int(c.attrib.get("s", 0))
            color = xfs[s_idx] if s_idx < len(xfs) else None
            if color not in color_to_diff:
                continue
            v = c.find("s:v", ns)
            if v is None or v.text is None:
                continue
            val = shared_strings[int(v.text)] if c.attrib.get("t") == "s" else v.text
            val = val.strip()
            if not val:
                continue
            key = normalize_name(val)
            if key and color_to_diff[color] != "Unranked":
                ratings[key] = color_to_diff[color]

    return ratings


def parse_lain_sheet() -> list[dict[str, str | None]]:
    """Parse all active platforms from Official LainKusanagi CSV."""
    rows = fetch_csv(LAIN_SHEET_ID, LAIN_GID)
    max_cols = max((len(r) for r in rows), default=0)
    grid = [r + [""] * (max_cols - len(r)) for r in rows]

    # Locate every platform header cell (row_idx, col_idx, platform_name)
    # Platforms sit in two vertical tracks: left (col 0..2) and right (col 4..7).
    anchors: list[tuple[int, int, str]] = []
    for r_idx, row in enumerate(grid):
        for c_idx, cell in enumerate(row):
            matched = match_platform_header(cell)
            if matched is not None:
                anchors.append((r_idx, c_idx, matched))

    # Determine the end row for each anchor (next anchor in the same horizontal track)
    def track_of(col: int) -> int:
        return 0 if col < 3 else 1

    boxes: list[dict[str, str | None]] = []
    seen_ids: set[str] = set()

    for idx, (start_row, start_col, platform) in enumerate(anchors):
        if platform == "__EXCLUDED__":
            continue

        track = track_of(start_col)
        end_row = len(grid)
        for next_row, next_col, _ in anchors[idx + 1 :]:
            if track_of(next_col) == track and next_row > start_row:
                end_row = next_row
                break

        # Find the category header row (first row after start_row containing a known category)
        col_end = 3 if track == 0 else min(max_cols, start_col + 3)
        cat_row = None
        col_categories: dict[int, tuple[str, str | None]] = {}

        for r in range(start_row + 1, min(start_row + 6, end_row)):
            found: dict[int, tuple[str, str | None]] = {}
            for c in range(start_col, col_end):
                val = grid[r][c].strip().lower()
                if val in CATEGORY_MAP:
                    initial_tag = None
                    if val == "assumed breach active directory chains":
                        initial_tag = "Assumed Breach"
                    elif val == "priv esc not in scope:":
                        initial_tag = "Priv Esc not in scope"
                    found[c] = (CATEGORY_MAP[val], initial_tag)
            if found:
                cat_row = r
                col_categories = found
                # Also check the immediately following row for staggered sub-column headers
                # (e.g., Hacker Blueprint's "Priv Esc not in scope:" in col 5 on cat_row + 1).
                if r + 1 < end_row:
                    for c in range(start_col, col_end):
                        if c not in col_categories:
                            val_next = grid[r + 1][c].strip().lower()
                            if val_next in CATEGORY_MAP:
                                col_categories[c] = (
                                    CATEGORY_MAP[val_next],
                                    "Priv Esc not in scope" if "priv esc" in val_next else None,
                                )
                break

        if cat_row is None:
            continue

        platform_slug = PLATFORMS[platform]["slug"]

        for col, (category, initial_tag) in col_categories.items():
            current_tag = initial_tag
            for r in range(cat_row + 1, end_row):
                raw = grid[r][col].strip()
                if not raw:
                    continue

                # Stop if we hit a changelog or update block
                if any(p.match(raw) for p in STOP_PATTERNS):
                    break

                # Check if this cell is an in-column sub-header tag
                matched_tag = None
                for pat, tag_label in TAG_PATTERNS:
                    if pat.match(raw):
                        matched_tag = tag_label
                        break
                if matched_tag is not None:
                    current_tag = matched_tag
                    continue

                # Skip multi-line descriptive blurbs
                if "\n" in raw or len(raw) > 70:
                    continue

                box_id = f"{platform_slug}:{slugify(raw)}"
                if box_id in seen_ids:
                    continue
                seen_ids.add(box_id)

                boxes.append(
                    {
                        "id": box_id,
                        "name": raw,
                        "platform": platform,
                        "category": category,
                        "difficulty": "Unranked",
                        "tag": current_tag,
                    }
                )

    return boxes


def main() -> None:
    print("Fetching Official LainKusanagi list...")
    boxes = parse_lain_sheet()

    print("Fetching difficulty ratings (Jubba402 + Blue Pho3nix)...")
    jubba_diffs = parse_jubba_difficulties()
    ref_diffs = parse_ref_tracker_difficulties()

    rated = 0
    for box in boxes:
        key = normalize_name(str(box["name"]))
        diff = jubba_diffs.get(key) or ref_diffs.get(key) or "Unranked"
        box["difficulty"] = diff
        if diff != "Unranked":
            rated += 1

    payload = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sources": {
            "lain": f"https://docs.google.com/spreadsheets/d/{LAIN_SHEET_ID}/edit?gid={LAIN_GID}",
            "jubba": f"https://docs.google.com/spreadsheets/d/{JUBBA_SHEET_ID}/edit?gid={JUBBA_GID}",
            "trackerRef": f"https://docs.google.com/spreadsheets/d/{REF_SHEET_ID}/edit?gid=0",
        },
        "platforms": {
            name: {"url": meta["url"]} for name, meta in PLATFORMS.items()
        },
        "boxes": boxes,
    }

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    # Summary
    by_platform: dict[str, int] = {}
    for b in boxes:
        p = str(b["platform"])
        by_platform[p] = by_platform.get(p, 0) + 1

    print(f"Wrote {len(boxes)} boxes ({rated} rated, {len(boxes) - rated} unranked) to {OUTPUT_PATH}")
    for p, count in by_platform.items():
        print(f"  - {p}: {count}")


if __name__ == "__main__":
    main()
