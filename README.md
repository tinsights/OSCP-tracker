# OSCP Box Tracker

An extremely simple, zero-build static web app to track OSCP preparation using **LainKusanagi's OSCP-like machines list**.

## Features

- **Persistent Box Tracking**: Track completed boxes and mastery level (`No Hints Needed`, `Learned Something`, `Try Harder`) in browser `localStorage`, with an overall segmented progress bar.
- **Search, Multi-Select Filters & Box Details**: Instant search across box names, platforms, tags, and notes; multi-select checkbox filters for Platform, OS/Category, and Difficulty; direct links to each platform portal.
- **Simple Notes, `#tags` & Obsidian Integration**: Per-box in-app notes with auto-save that automatically extract `#tags` (e.g. `#sqli`, `#suid`, `#ad/kerberos`) into clickable row pills and a multi-select **Tags** filter, plus optional `obsidian://` vault linking (paste any existing Obsidian URL to auto-detect vault & folder pattern, open completed box notes in one click without cluttering undone rows, create-if-missing directly from the Random Box Suggester, and Open → Search → Create fallbacks + per-box URL overrides in Box Details).
- **Random Box Suggester**: Single in-place randomizer bar respecting your active multi-select filters (e.g. *Windows or Linux* across *PG Play, PG Practice, or HTB* — defaults to *Not Done*, or set Status to *Needs Redo* to revisit boxes where you used hints).
- **Backup & Restore**: Export and import your progress (and Obsidian settings) as JSON.

## Run Locally

Because the app fetches `./data/boxes.json`, serve the directory over local HTTP:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Deploy to GitHub Pages

No build step is required:

1. Push this repository to GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select `main` and `/ (root)`, then click **Save**.

## Updating the Box List

`data/boxes.json` is generated from LainKusanagi's official Google Sheet (excluding deprecated/outdated platforms such as TryHackMe and Virtual Hacking Labs) and enriched with difficulty ratings where available (`Unranked` otherwise).

To refresh `data/boxes.json` whenever Lain updates the list:

```bash
python3 scripts/sync_boxes.py
```

Requires only Python 3 (standard library, no external dependencies).

## Data Sources & Credits

- **Canonical Box List**: [LainKusanagi's list of OSCP-like machines](https://docs.google.com/spreadsheets/d/18weuz_Eeynr6sXFQ87Cd5F0slOj9Z6rt/edit?gid=487240997)
- **Difficulty Ratings**: [Jubba402's fork with difficulty ratings](https://docs.google.com/spreadsheets/d/13YoNQuY6HC5ot-lZiX2tY9pR5mvwnp3xV6lHs78DlqQ/edit?gid=878934599) and [Blue Pho3nix's study tracker](https://docs.google.com/spreadsheets/d/1rIW2d6zdN_Xjvy-EaMq-4-3CaqGTmn-6wE9CfFJtB9E/edit?gid=0)
- **Tracker UX Inspiration**: [Blue Pho3nix's study tracker](https://docs.google.com/spreadsheets/d/1rIW2d6zdN_Xjvy-EaMq-4-3CaqGTmn-6wE9CfFJtB9E/edit?gid=0)
