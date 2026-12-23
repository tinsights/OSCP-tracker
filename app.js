"use strict";

const STORAGE_KEY = "oscp_tracker_v1";
const OBSIDIAN_STORAGE_KEY = "oscp_tracker_obsidian_v1";
const DEFAULT_OBSIDIAN_TEMPLATE = "{platform}/{clean_name}";

const state = {
  boxes: [],
  platforms: {},
  generatedAt: "",
  progress: {}, // { [boxId]: { done: bool, mastery: ""|"no_hints"|"learned"|"try_harder", notes: string, obsidianPath?: string } }
  obsidian: {
    vault: "",
    pathTemplate: DEFAULT_OBSIDIAN_TEMPLATE,
  },
  filters: {
    search: "",
    platforms: new Set(),
    categories: new Set(),
    difficulties: new Set(),
    tags: new Set(),
    status: "",
  },
  lastRandomId: null,
  activeModalId: null,
};

const els = {
  progressSummary: document.getElementById("progress-summary"),
  progressBar: document.getElementById("progress-bar"),
  segNoHints: document.getElementById("seg-no-hints"),
  segLearned: document.getElementById("seg-learned"),
  segTryHarder: document.getElementById("seg-try-harder"),
  segDoneOther: document.getElementById("seg-done-other"),
  countNoHints: document.getElementById("count-no-hints"),
  countLearned: document.getElementById("count-learned"),
  countTryHarder: document.getElementById("count-try-harder"),
  countNotDone: document.getElementById("count-not-done"),
  statChips: document.querySelectorAll(".stat-chip"),

  searchInput: document.getElementById("search-input"),
  msPlatform: document.getElementById("ms-platform"),
  msPlatformOptions: document.getElementById("ms-platform-options"),
  msCategory: document.getElementById("ms-category"),
  msDifficulty: document.getElementById("ms-difficulty"),
  msTags: document.getElementById("ms-tags"),
  msTagsOptions: document.getElementById("ms-tags-options"),
  multiSelects: document.querySelectorAll(".multi-select"),
  filterStatus: document.getElementById("filter-status"),
  btnClearFilters: document.getElementById("btn-clear-filters"),

  randomCard: document.getElementById("random-card"),
  randomIdle: document.getElementById("random-idle"),
  randomResult: document.getElementById("random-result"),
  randomKicker: document.getElementById("random-kicker"),
  randomName: document.getElementById("random-name"),
  randomBadges: document.getElementById("random-badges"),
  randomMeta: document.getElementById("random-meta"),
  randomPlatformLink: document.getElementById("random-platform-link"),
  randomObsidianLink: document.getElementById("random-obsidian-link"),
  btnRandomDetails: document.getElementById("btn-random-details"),
  btnRandom: document.getElementById("btn-random"),
  btnRandomClose: document.getElementById("btn-random-close"),

  resultsCount: document.getElementById("results-count"),
  boxList: document.getElementById("box-list"),
  dataUpdated: document.getElementById("data-updated"),

  btnObsidian: document.getElementById("btn-obsidian"),
  obsidianStatusDot: document.getElementById("obsidian-status-dot"),
  btnExport: document.getElementById("btn-export"),
  btnImport: document.getElementById("btn-import"),
  importFile: document.getElementById("import-file"),

  modal: document.getElementById("box-modal"),
  modalTitle: document.getElementById("modal-title"),
  modalBadges: document.getElementById("modal-badges"),
  modalPlatform: document.getElementById("modal-platform"),
  modalPlatformLink: document.getElementById("modal-platform-link"),
  modalDone: document.getElementById("modal-done"),
  modalMastery: document.getElementById("modal-mastery"),
  modalObsidianUnconfigured: document.getElementById("modal-obsidian-unconfigured"),
  btnModalConnectObsidian: document.getElementById("btn-modal-connect-obsidian"),
  modalObsidianConfigured: document.getElementById("modal-obsidian-configured"),
  modalObsidianResolved: document.getElementById("modal-obsidian-resolved"),
  modalObsidianOpen: document.getElementById("modal-obsidian-open"),
  modalObsidianSearch: document.getElementById("modal-obsidian-search"),
  modalObsidianCreate: document.getElementById("modal-obsidian-create"),
  modalObsidianOverrideWrap: document.getElementById("modal-obsidian-override-wrap"),
  modalObsidianPath: document.getElementById("modal-obsidian-path"),
  modalNotes: document.getElementById("modal-notes"),
  modalSaveStatus: document.getElementById("modal-save-status"),

  obsidianModal: document.getElementById("obsidian-modal"),
  obsSampleUrl: document.getElementById("obs-sample-url"),
  obsSampleFeedback: document.getElementById("obs-sample-feedback"),
  obsVault: document.getElementById("obs-vault"),
  obsTemplate: document.getElementById("obs-template"),
  obsPreview: document.getElementById("obs-preview"),
  obsPresetBtns: document.querySelectorAll("[data-obs-preset]"),
  btnObsDisconnect: document.getElementById("btn-obs-disconnect"),
  btnObsCancel: document.getElementById("btn-obs-cancel"),
  btnObsSave: document.getElementById("btn-obs-save"),
};

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
  } catch (err) {
    console.error("Failed to save progress to localStorage:", err);
  }
}

function loadObsidianConfig() {
  try {
    const raw = localStorage.getItem(OBSIDIAN_STORAGE_KEY);
    if (!raw) return { vault: "", pathTemplate: DEFAULT_OBSIDIAN_TEMPLATE };
    const parsed = JSON.parse(raw);
    return {
      vault: typeof parsed?.vault === "string" ? parsed.vault.trim() : "",
      pathTemplate:
        typeof parsed?.pathTemplate === "string" && parsed.pathTemplate.trim()
          ? parsed.pathTemplate.trim()
          : DEFAULT_OBSIDIAN_TEMPLATE,
    };
  } catch {
    return { vault: "", pathTemplate: DEFAULT_OBSIDIAN_TEMPLATE };
  }
}

function saveObsidianConfig() {
  try {
    localStorage.setItem(OBSIDIAN_STORAGE_KEY, JSON.stringify(state.obsidian));
  } catch (err) {
    console.error("Failed to save Obsidian config:", err);
  }
}

function isObsidianConfigured() {
  return Boolean(state.obsidian.vault && state.obsidian.vault.trim());
}

function cleanBoxName(name) {
  let s = String(name || "").trim();
  while (/\s*\([^)]*\)\s*$/.test(s)) {
    s = s.replace(/\s*\([^)]*\)\s*$/, "");
  }
  return s.replace(/\//g, "-").trim() || String(name || "").replace(/\//g, "-").trim();
}

function sanitizePathSegment(seg) {
  return String(seg || "").replace(/\//g, "-").trim();
}

function resolveVaultFilePath(box, templateOverride, customRelativePath) {
  if (customRelativePath && customRelativePath.trim()) {
    return customRelativePath.trim().replace(/^\/+|\/+$/g, "").replace(/\.md$/i, "");
  }
  const tpl =
    (templateOverride !== undefined ? templateOverride : state.obsidian.pathTemplate || "")
      .trim() || "{clean_name}";
  const slug = String(box.id || "").split(":")[0] || sanitizePathSegment(box.platform).toLowerCase();

  const resolved = tpl
    .replace(/\{clean_name\}/g, cleanBoxName(box.name))
    .replace(/\{name\}/g, sanitizePathSegment(box.name))
    .replace(/\{platform\}/g, sanitizePathSegment(box.platform))
    .replace(/\{platform_slug\}/g, sanitizePathSegment(slug))
    .replace(/\{category\}/g, sanitizePathSegment(box.category));

  return resolved
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.md$/i, "");
}

function buildObsidianOpenUri(box, entry) {
  const custom = (entry?.obsidianPath || "").trim();
  if (/^obsidian:\/\//i.test(custom)) return custom;
  if (!isObsidianConfigured()) return "#";
  const filePath = resolveVaultFilePath(box, undefined, custom);
  return `obsidian://open?vault=${encodeURIComponent(state.obsidian.vault)}&file=${encodeURIComponent(filePath)}`;
}

function buildObsidianEnsureUri(box, entry) {
  // Used on Random Box Suggester & explicit "Create note":
  // Opens existing note untouched if present, or creates an empty .md file if and only if missing.
  const custom = (entry?.obsidianPath || "").trim();
  if (/^obsidian:\/\//i.test(custom)) return custom;
  if (!isObsidianConfigured()) return "#";
  const filePath = resolveVaultFilePath(box, undefined, custom);
  return `obsidian://new?vault=${encodeURIComponent(state.obsidian.vault)}&file=${encodeURIComponent(filePath)}&append=true`;
}

function buildObsidianSearchUri(box) {
  if (!isObsidianConfigured()) return "#";
  const query = cleanBoxName(box.name);
  return `obsidian://search?vault=${encodeURIComponent(state.obsidian.vault)}&query=${encodeURIComponent(query)}`;
}

function parseSampleObsidianUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!/^obsidian:\/\//i.test(trimmed)) return null;
  try {
    const u = new URL(trimmed);
    const vault = (u.searchParams.get("vault") || "").trim();
    const rawFile = (u.searchParams.get("file") || u.searchParams.get("filepath") || "").trim();
    if (!vault) return null;

    const cleanedFile = rawFile.replace(/^\/+|\/+$/g, "").replace(/\.md$/i, "");
    if (!cleanedFile) {
      return { vault, pathTemplate: DEFAULT_OBSIDIAN_TEMPLATE };
    }

    const parts = cleanedFile.split("/").filter(Boolean);
    if (parts.length <= 1) {
      return { vault, pathTemplate: "{clean_name}" };
    }

    const platformLowers = new Map();
    for (const pName of Object.keys(state.platforms)) {
      platformLowers.set(pName.toLowerCase(), "{platform}");
      platformLowers.set(sanitizePathSegment(pName).toLowerCase(), "{platform}");
    }
    platformLowers.set("hackthebox", "{platform}");
    platformLowers.set("vulnlab", "{platform}");

    const slugSet = new Set(["htb", "pg-practice", "pg-play", "hack-smarter", "vulnlab", "hacker-blueprint"]);
    const catSet = new Set(["linux", "windows", "active directory"]);

    const dirTokens = parts.slice(0, -1).map((seg) => {
      const low = seg.toLowerCase().trim();
      if (slugSet.has(low)) return "{platform_slug}";
      if (platformLowers.has(low)) return "{platform}";
      if (catSet.has(low)) return "{category}";
      return seg;
    });

    return {
      vault,
      pathTemplate: `${dirTokens.join("/")}/{clean_name}`,
    };
  } catch {
    return null;
  }
}

function getBoxEntry(boxId) {
  return state.progress[boxId] || { done: false, mastery: "", notes: "", obsidianPath: "" };
}

function updateBoxEntry(boxId, patch) {
  const prev = getBoxEntry(boxId);
  const next = { ...prev, ...patch };
  const hasNotes = Boolean(next.notes && next.notes.trim());
  const hasObsPath = Boolean(next.obsidianPath && next.obsidianPath.trim());
  if (!next.done && !next.mastery && !hasNotes && !hasObsPath) {
    delete state.progress[boxId];
  } else {
    state.progress[boxId] = next;
  }
  saveProgress();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function difficultyClass(diff) {
  switch ((diff || "").toLowerCase()) {
    case "easy": return "badge-diff-easy";
    case "medium": return "badge-diff-medium";
    case "hard": return "badge-diff-hard";
    default: return "badge-diff-unranked";
  }
}

const NOTE_TAG_RE = /(?:^|\s)#([a-zA-Z][a-zA-Z0-9_/-]{0,39})/g;

function extractNoteTags(notes) {
  if (!notes) return [];
  const seen = new Set();
  const tags = [];
  NOTE_TAG_RE.lastIndex = 0;
  let m;
  while ((m = NOTE_TAG_RE.exec(notes)) !== null) {
    const cleaned = m[1].replace(/[/-]+$/, "").toLowerCase();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      tags.push(cleaned);
    }
  }
  return tags;
}

function badgesHtml(box, interactiveTags = false) {
  const parts = [
    `<span class="badge badge-cat">${escapeHtml(box.category)}</span>`,
    `<span class="badge ${difficultyClass(box.difficulty)}">${escapeHtml(box.difficulty)}</span>`,
  ];
  if (box.tag) {
    parts.push(`<span class="badge badge-tag">${escapeHtml(box.tag)}</span>`);
  }
  const entry = getBoxEntry(box.id);
  const userTags = extractNoteTags(entry.notes);
  for (const t of userTags) {
    if (interactiveTags) {
      const active = state.filters.tags.has(t);
      parts.push(
        `<button type="button" class="badge badge-user-tag ${active ? "is-active" : ""}" data-user-tag="${escapeHtml(t)}" title="Filter by #${escapeHtml(t)}">#${escapeHtml(t)}</button>`
      );
    } else {
      parts.push(`<span class="badge badge-user-tag">#${escapeHtml(t)}</span>`);
    }
  }
  return parts.join("");
}

function matchesFilters(box, filters) {
  const entry = getBoxEntry(box.id);

  if (filters.platforms.size > 0 && !filters.platforms.has(box.platform)) return false;
  if (filters.categories.size > 0 && !filters.categories.has(box.category)) return false;
  if (filters.difficulties.size > 0 && !filters.difficulties.has(box.difficulty)) return false;

  if (filters.tags.size > 0) {
    const boxTags = extractNoteTags(entry.notes);
    if (!boxTags.some((t) => filters.tags.has(t))) return false;
  }

  if (filters.status) {
    if (filters.status === "not_done" && entry.done) return false;
    if (filters.status === "done" && !entry.done) return false;
    if (filters.status === "needs_redo" && !(entry.mastery === "try_harder" || entry.mastery === "learned")) return false;
    if (filters.status === "no_hints" && entry.mastery !== "no_hints") return false;
    if (filters.status === "learned" && entry.mastery !== "learned") return false;
    if (filters.status === "try_harder" && entry.mastery !== "try_harder") return false;
  }

  if (filters.search) {
    const q = filters.search.toLowerCase();
    const haystack = `${box.name} ${box.platform} ${box.category} ${box.tag || ""} ${entry.notes || ""}`.toLowerCase();
    if (!haystack.includes(q)) return false;
  }

  return true;
}

function hasActiveFilters() {
  const f = state.filters;
  return Boolean(
    f.search ||
    f.platforms.size > 0 ||
    f.categories.size > 0 ||
    f.difficulties.size > 0 ||
    f.tags.size > 0 ||
    f.status
  );
}

function renderTagOptions() {
  const counts = new Map();
  for (const box of state.boxes) {
    const entry = getBoxEntry(box.id);
    for (const t of extractNoteTags(entry.notes)) {
      counts.set(t, (counts.get(t) || 0) + 1);
    }
  }
  // Keep any currently checked tags visible even if their count just hit 0 during live editing
  for (const selected of state.filters.tags) {
    if (!counts.has(selected)) counts.set(selected, 0);
  }

  const sortedTags = Array.from(counts.keys()).sort();
  if (sortedTags.length === 0) {
    els.msTagsOptions.innerHTML = `<div class="multi-empty">Add <code>#tags</code> in any box's Notes (e.g. <code>#sqli</code>) to filter here.</div>`;
  } else {
    els.msTagsOptions.innerHTML = sortedTags
      .map((t) => {
        const checked = state.filters.tags.has(t) ? "checked" : "";
        return `<label class="multi-option"><input type="checkbox" value="${escapeHtml(t)}" ${checked}> <span>#${escapeHtml(t)}</span> <span class="tag-option-count">${counts.get(t)}</span></label>`;
      })
      .join("");
  }
  updateMultiSelectSummary(els.msTags, state.filters.tags);
}

function updateMultiSelectSummary(detailsEl, selectedSet) {
  const summary = detailsEl.querySelector(".multi-select-summary");
  const defaultLabel = detailsEl.dataset.default || "All";
  const shortLabel = detailsEl.dataset.short || "Selected";
  const count = selectedSet.size;

  detailsEl.classList.toggle("has-selection", count > 0);
  if (count === 0) {
    summary.textContent = defaultLabel;
    return;
  }

  const prefix = detailsEl === els.msTags ? "#" : "";
  const values = Array.from(selectedSet).map((v) => `${prefix}${v}`);
  const joined = values.join(", ");
  if (count === 1 || (count === 2 && joined.length <= 24)) {
    summary.textContent = joined;
  } else {
    summary.textContent = `${shortLabel} (${count})`;
  }
}

function renderProgress() {
  const total = state.boxes.length;
  let done = 0;
  let noHints = 0;
  let learned = 0;
  let tryHarder = 0;
  let doneOther = 0;

  for (const box of state.boxes) {
    const entry = getBoxEntry(box.id);
    if (entry.done) {
      done += 1;
      if (entry.mastery === "no_hints") noHints += 1;
      else if (entry.mastery === "learned") learned += 1;
      else if (entry.mastery === "try_harder") tryHarder += 1;
      else doneOther += 1;
    }
  }

  const pct = total ? Math.round((done / total) * 100) : 0;
  els.progressSummary.textContent = `${done} / ${total} Done (${pct}%)`;
  els.progressBar.setAttribute("aria-valuenow", String(pct));

  const toPct = (n) => (total ? `${(n / total) * 100}%` : "0%");
  els.segNoHints.style.width = toPct(noHints);
  els.segLearned.style.width = toPct(learned);
  els.segTryHarder.style.width = toPct(tryHarder);
  els.segDoneOther.style.width = toPct(doneOther);

  els.countNoHints.textContent = String(noHints);
  els.countLearned.textContent = String(learned);
  els.countTryHarder.textContent = String(tryHarder);
  els.countNotDone.textContent = String(total - done);

  els.statChips.forEach((chip) => {
    chip.classList.toggle("active", state.filters.status === chip.dataset.statusFilter);
  });
}

function renderList() {
  const filtered = state.boxes.filter((b) => matchesFilters(b, state.filters));
  els.btnClearFilters.hidden = !hasActiveFilters();
  els.resultsCount.textContent = `Showing ${filtered.length} of ${state.boxes.length} boxes`;

  if (filtered.length === 0) {
    els.boxList.innerHTML = `<div class="empty-state">No boxes match your current filters.</div>`;
    return;
  }

  // Group by platform preserving catalog order
  const groups = new Map();
  for (const box of filtered) {
    if (!groups.has(box.platform)) groups.set(box.platform, []);
    groups.get(box.platform).push(box);
  }

  const html = [];
  for (const [platform, boxes] of groups.entries()) {
    const doneInGroup = boxes.filter((b) => getBoxEntry(b.id).done).length;
    const platformUrl = state.platforms[platform]?.url || "#";

    html.push(`
      <section class="platform-group">
        <div class="platform-header">
          <div class="platform-header-left">
            <span class="platform-name">${escapeHtml(platform)}</span>
            <span class="platform-count">${doneInGroup} / ${boxes.length} done</span>
          </div>
          <a class="platform-link" href="${escapeHtml(platformUrl)}" target="_blank" rel="noopener noreferrer">Open portal ↗</a>
        </div>
    `);

    for (const box of boxes) {
      const entry = getBoxEntry(box.id);
      const hasNote = Boolean(entry.notes && entry.notes.trim());
      const hasCustomObs = Boolean(entry.obsidianPath && entry.obsidianPath.trim());
      const showRowObsidian = isObsidianConfigured() && (entry.done || hasCustomObs);
      const rowObsUri = showRowObsidian ? buildObsidianOpenUri(box, entry) : "";

      html.push(`
        <div class="box-row ${entry.done ? "is-done" : ""}" data-box-id="${escapeHtml(box.id)}">
          <input
            type="checkbox"
            class="box-check"
            aria-label="Mark ${escapeHtml(box.name)} as done"
            ${entry.done ? "checked" : ""}
          >
          <div class="box-main">
            <button type="button" class="box-name-btn">${escapeHtml(box.name)}</button>
            <span class="badges">${badgesHtml(box, true)}</span>
          </div>
          <select class="mastery-select" data-mastery="${escapeHtml(entry.mastery)}" aria-label="Mastery for ${escapeHtml(box.name)}">
            <option value="" ${entry.mastery === "" ? "selected" : ""}>— Mastery —</option>
            <option value="no_hints" ${entry.mastery === "no_hints" ? "selected" : ""}>No Hints Needed</option>
            <option value="learned" ${entry.mastery === "learned" ? "selected" : ""}>Learned Something</option>
            <option value="try_harder" ${entry.mastery === "try_harder" ? "selected" : ""}>Try Harder</option>
          </select>
          <div class="row-actions">
            ${
              showRowObsidian
                ? `<a class="btn obsidian-row-btn" href="${escapeHtml(rowObsUri)}" title="${hasCustomObs ? "Open pinned Obsidian link" : "Open note in Obsidian"}">${hasCustomObs ? "Obsidian ● ↗" : "Obsidian ↗"}</a>`
                : ""
            }
            <button
              type="button"
              class="btn note-btn ${hasNote ? "has-note" : ""}"
              title="${hasNote ? "View or edit notes" : "Add notes"}"
            >${hasNote ? "Notes ●" : "Notes"}</button>
          </div>
        </div>
      `);
    }

    html.push(`</section>`);
  }

  els.boxList.innerHTML = html.join("");
}

function renderObsidianStatus() {
  const configured = isObsidianConfigured();
  els.obsidianStatusDot.hidden = !configured;
  els.btnObsidian.title = configured
    ? `Obsidian connected (${state.obsidian.vault})`
    : "Configure Obsidian vault integration";

  // Refresh active random card Obsidian button if visible
  if (state.lastRandomId) {
    const box = state.boxes.find((b) => b.id === state.lastRandomId);
    if (box && configured) {
      els.randomObsidianLink.href = buildObsidianEnsureUri(box, getBoxEntry(box.id));
      els.randomObsidianLink.hidden = false;
    } else {
      els.randomObsidianLink.hidden = true;
    }
  } else {
    els.randomObsidianLink.hidden = true;
  }
}

function renderAll() {
  renderObsidianStatus();
  renderTagOptions();
  renderProgress();
  renderList();
}

function resetRandomCard() {
  state.lastRandomId = null;
  els.randomCard.classList.add("is-idle");
  els.randomIdle.hidden = false;
  els.randomResult.hidden = true;
  els.randomPlatformLink.hidden = true;
  els.randomObsidianLink.hidden = true;
  els.btnRandomDetails.hidden = true;
  els.btnRandomClose.hidden = true;
  els.btnRandom.textContent = "Pick Random Box";
}

function pickRandomBox() {
  // Respect active filters; if no status filter is chosen, prefer Not Done boxes first
  let candidates = state.boxes.filter((b) => matchesFilters(b, state.filters));
  let kicker = "Suggested Box";

  if (!state.filters.status) {
    const notDone = candidates.filter((b) => !getBoxEntry(b.id).done);
    if (notDone.length > 0) {
      candidates = notDone;
      kicker = "Suggested Box (Not Done)";
    } else if (candidates.length > 0) {
      kicker = "Suggested Box (All matching boxes done!)";
    }
  } else if (state.filters.status === "needs_redo") {
    kicker = "Suggested Redo";
  }

  els.randomCard.classList.remove("is-idle");
  els.randomIdle.hidden = true;
  els.randomResult.hidden = false;
  els.btnRandomClose.hidden = false;
  els.btnRandom.textContent = "Pick Another";

  if (candidates.length === 0) {
    els.randomKicker.textContent = "No Matching Boxes";
    els.randomName.textContent = "Try broadening your filters";
    els.randomBadges.innerHTML = "";
    els.randomMeta.textContent = "";
    els.randomPlatformLink.hidden = true;
    els.randomObsidianLink.hidden = true;
    els.btnRandomDetails.hidden = true;
    state.lastRandomId = null;
    return;
  }

  let pool = candidates;
  if (candidates.length > 1 && state.lastRandomId) {
    pool = candidates.filter((b) => b.id !== state.lastRandomId);
  }

  const chosen = pool[Math.floor(Math.random() * pool.length)];
  state.lastRandomId = chosen.id;

  const platformUrl = state.platforms[chosen.platform]?.url || "#";
  els.randomKicker.textContent = kicker;
  els.randomName.textContent = chosen.name;
  els.randomBadges.innerHTML = badgesHtml(chosen);
  els.randomMeta.textContent = chosen.platform;
  els.randomPlatformLink.href = platformUrl;
  els.randomPlatformLink.hidden = false;
  if (isObsidianConfigured()) {
    els.randomObsidianLink.href = buildObsidianEnsureUri(chosen, getBoxEntry(chosen.id));
    els.randomObsidianLink.hidden = false;
  } else {
    els.randomObsidianLink.hidden = true;
  }
  els.btnRandomDetails.hidden = false;
}

function refreshModalObsidianSection(box) {
  const entry = getBoxEntry(box.id);
  const configured = isObsidianConfigured();
  const custom = (entry.obsidianPath || "").trim();
  const hasFullObsUrl = /^obsidian:\/\//i.test(custom);

  if (!configured && !hasFullObsUrl) {
    els.modalObsidianUnconfigured.hidden = false;
    els.modalObsidianConfigured.hidden = true;
    return;
  }

  els.modalObsidianUnconfigured.hidden = true;
  els.modalObsidianConfigured.hidden = false;

  if (hasFullObsUrl) {
    els.modalObsidianResolved.textContent = "Custom Obsidian URL pinned";
  } else {
    const relPath = resolveVaultFilePath(box, undefined, custom);
    els.modalObsidianResolved.textContent = `${state.obsidian.vault} / ${relPath}.md`;
  }

  els.modalObsidianOpen.href = buildObsidianOpenUri(box, entry);
  els.modalObsidianSearch.href = buildObsidianSearchUri(box);
  els.modalObsidianCreate.href = buildObsidianEnsureUri(box, entry);
  els.modalObsidianSearch.hidden = !configured;
  els.modalObsidianCreate.hidden = !configured;
}

function openModal(boxId, focusNotes = false) {
  const box = state.boxes.find((b) => b.id === boxId);
  if (!box) return;

  state.activeModalId = boxId;
  const entry = getBoxEntry(boxId);
  const platformUrl = state.platforms[box.platform]?.url || "#";

  els.modalTitle.textContent = box.name;
  els.modalBadges.innerHTML = badgesHtml(box);
  els.modalPlatform.textContent = box.platform;
  els.modalPlatformLink.href = platformUrl;
  els.modalDone.checked = Boolean(entry.done);
  els.modalMastery.value = entry.mastery || "";
  els.modalObsidianPath.value = entry.obsidianPath || "";
  els.modalObsidianOverrideWrap.open = Boolean(entry.obsidianPath && entry.obsidianPath.trim());
  els.modalNotes.value = entry.notes || "";
  els.modalSaveStatus.textContent = "";

  refreshModalObsidianSection(box);

  if (!els.modal.open) {
    els.modal.showModal();
  }
  if (focusNotes) {
    els.modalNotes.focus();
  }
}

function updateObsidianPreview() {
  const vault = els.obsVault.value.trim() || "<VaultName>";
  const tpl = els.obsTemplate.value.trim() || "{clean_name}";

  const sampleHtb = { id: "htb:nibbles", name: "Nibbles", platform: "Hack The Box", category: "Linux" };
  const samplePg = { id: "pg-practice:nibbles", name: "Nibbles", platform: "Proving Grounds Practice", category: "Linux" };
  const sampleAnnotated = { id: "hack-smarter:verbose-harder", name: "Verbose (harder)", platform: "Hack Smarter Labs", category: "Linux" };

  const p1 = resolveVaultFilePath(sampleHtb, tpl);
  const p2 = resolveVaultFilePath(samplePg, tpl);
  const p3 = resolveVaultFilePath(sampleAnnotated, tpl);
  const collisionNote =
    p1 === p2
      ? `<div>Note: Same-named boxes across platforms resolve to <code>${escapeHtml(p1)}.md</code> (Obsidian opens shortest match). Add <code>{platform}/</code> to separate them.</div>`
      : "";

  els.obsPreview.innerHTML = `
    <div><strong>Live preview</strong> (Vault: <code>${escapeHtml(vault)}</code>)</div>
    <div>HTB Nibbles → <code>${escapeHtml(p1)}.md</code></div>
    <div>PG Nibbles → <code>${escapeHtml(p2)}.md</code></div>
    <div>Verbose (harder) → <code>${escapeHtml(p3)}.md</code></div>
    ${collisionNote}
  `;
}

function openObsidianModal() {
  els.obsSampleUrl.value = "";
  els.obsSampleFeedback.textContent = "";
  els.obsVault.value = state.obsidian.vault || "";
  els.obsTemplate.value = state.obsidian.pathTemplate || DEFAULT_OBSIDIAN_TEMPLATE;
  els.btnObsDisconnect.hidden = !isObsidianConfigured();
  updateObsidianPreview();
  els.obsidianModal.showModal();
  els.obsVault.focus();
}

function exportProgress() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    obsidian: state.obsidian,
    progress: state.progress,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `oscp-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importProgress(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ""));
      const incoming = parsed.progress && typeof parsed.progress === "object" ? parsed.progress : parsed;
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        throw new Error("Invalid backup format");
      }
      state.progress = incoming;
      saveProgress();
      if (parsed.obsidian && typeof parsed.obsidian === "object") {
        state.obsidian = {
          vault: typeof parsed.obsidian.vault === "string" ? parsed.obsidian.vault.trim() : "",
          pathTemplate:
            typeof parsed.obsidian.pathTemplate === "string" && parsed.obsidian.pathTemplate.trim()
              ? parsed.obsidian.pathTemplate.trim()
              : DEFAULT_OBSIDIAN_TEMPLATE,
        };
        saveObsidianConfig();
      }
      renderAll();
      alert("Progress imported successfully.");
    } catch (err) {
      alert(`Could not import file: ${err.message}`);
    }
  };
  reader.readAsText(file);
}

function bindMultiSelect(detailsEl, targetSet) {
  detailsEl.addEventListener("change", (e) => {
    if (e.target.type !== "checkbox") return;
    if (e.target.checked) {
      targetSet.add(e.target.value);
    } else {
      targetSet.delete(e.target.value);
    }
    updateMultiSelectSummary(detailsEl, targetSet);
    renderList();
  });

  detailsEl.addEventListener("toggle", () => {
    if (detailsEl.open) {
      els.multiSelects.forEach((other) => {
        if (other !== detailsEl) other.open = false;
      });
    }
  });
}

function bindEvents() {
  els.searchInput.addEventListener("input", (e) => {
    state.filters.search = e.target.value.trim();
    renderList();
  });

  bindMultiSelect(els.msPlatform, state.filters.platforms);
  bindMultiSelect(els.msCategory, state.filters.categories);
  bindMultiSelect(els.msDifficulty, state.filters.difficulties);
  bindMultiSelect(els.msTags, state.filters.tags);

  // Close open multi-select menus on outside click or Escape
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".multi-select")) {
      els.multiSelects.forEach((ms) => { ms.open = false; });
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      els.multiSelects.forEach((ms) => { ms.open = false; });
    }
  });

  els.filterStatus.addEventListener("change", (e) => {
    state.filters.status = e.target.value;
    renderAll();
  });

  els.btnClearFilters.addEventListener("click", () => {
    state.filters.search = "";
    state.filters.platforms.clear();
    state.filters.categories.clear();
    state.filters.difficulties.clear();
    state.filters.tags.clear();
    state.filters.status = "";

    els.searchInput.value = "";
    els.filterStatus.value = "";
    els.multiSelects.forEach((ms) => {
      ms.open = false;
      ms.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.checked = false;
      });
    });
    updateMultiSelectSummary(els.msPlatform, state.filters.platforms);
    updateMultiSelectSummary(els.msCategory, state.filters.categories);
    updateMultiSelectSummary(els.msDifficulty, state.filters.difficulties);
    renderTagOptions();
    renderAll();
  });

  els.statChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const target = chip.dataset.statusFilter;
      state.filters.status = state.filters.status === target ? "" : target;
      els.filterStatus.value = state.filters.status;
      renderAll();
    });
  });

  els.btnRandom.addEventListener("click", pickRandomBox);
  els.btnRandomClose.addEventListener("click", resetRandomCard);
  els.btnRandomDetails.addEventListener("click", () => {
    if (state.lastRandomId) openModal(state.lastRandomId, false);
  });

  // Delegated events for box list
  els.boxList.addEventListener("change", (e) => {
    const row = e.target.closest(".box-row");
    if (!row) return;
    const boxId = row.dataset.boxId;

    if (e.target.classList.contains("box-check")) {
      const checked = e.target.checked;
      updateBoxEntry(boxId, checked ? { done: true } : { done: false, mastery: "" });
      renderAll();
    } else if (e.target.classList.contains("mastery-select")) {
      const mastery = e.target.value;
      updateBoxEntry(boxId, mastery ? { done: true, mastery } : { mastery: "" });
      renderAll();
    }
  });

  els.boxList.addEventListener("click", (e) => {
    const tagBtn = e.target.closest("[data-user-tag]");
    if (tagBtn) {
      const t = tagBtn.dataset.userTag;
      if (state.filters.tags.has(t)) {
        state.filters.tags.delete(t);
      } else {
        state.filters.tags.add(t);
      }
      renderTagOptions();
      renderList();
      return;
    }

    const row = e.target.closest(".box-row");
    if (!row) return;
    const boxId = row.dataset.boxId;

    if (e.target.classList.contains("box-name-btn")) {
      openModal(boxId, false);
    } else if (e.target.classList.contains("note-btn")) {
      openModal(boxId, true);
    }
  });

  // Modal events
  els.modalDone.addEventListener("change", () => {
    if (!state.activeModalId) return;
    const checked = els.modalDone.checked;
    if (!checked) els.modalMastery.value = "";
    updateBoxEntry(state.activeModalId, checked ? { done: true } : { done: false, mastery: "" });
    renderAll();
  });

  els.modalMastery.addEventListener("change", () => {
    if (!state.activeModalId) return;
    const mastery = els.modalMastery.value;
    if (mastery) els.modalDone.checked = true;
    updateBoxEntry(state.activeModalId, mastery ? { done: true, mastery } : { mastery: "" });
    renderAll();
  });

  els.modalNotes.addEventListener("input", () => {
    if (!state.activeModalId) return;
    updateBoxEntry(state.activeModalId, { notes: els.modalNotes.value });
    els.modalSaveStatus.textContent = "Saved";
    const box = state.boxes.find((b) => b.id === state.activeModalId);
    if (box) els.modalBadges.innerHTML = badgesHtml(box);
    renderTagOptions();
    renderList();
  });

  els.modalObsidianPath.addEventListener("input", () => {
    if (!state.activeModalId) return;
    const box = state.boxes.find((b) => b.id === state.activeModalId);
    updateBoxEntry(state.activeModalId, { obsidianPath: els.modalObsidianPath.value.trim() });
    if (box) refreshModalObsidianSection(box);
    renderAll();
  });

  els.btnModalConnectObsidian.addEventListener("click", () => {
    openObsidianModal();
  });

  // Close modal when clicking backdrop
  els.modal.addEventListener("click", (e) => {
    if (e.target === els.modal) els.modal.close();
  });

  // Obsidian Setup Modal events
  els.btnObsidian.addEventListener("click", openObsidianModal);

  [els.randomObsidianLink, els.modalObsidianOpen, els.modalObsidianSearch, els.modalObsidianCreate].forEach((linkEl) => {
    linkEl.addEventListener("click", (e) => {
      const href = linkEl.getAttribute("href") || "";
      if (!href.startsWith("obsidian://")) {
        e.preventDefault();
        openObsidianModal();
      }
    });
  });

  els.obsSampleUrl.addEventListener("input", () => {
    const parsed = parseSampleObsidianUrl(els.obsSampleUrl.value);
    if (parsed) {
      els.obsVault.value = parsed.vault;
      els.obsTemplate.value = parsed.pathTemplate;
      els.obsSampleFeedback.textContent = `Detected vault "${parsed.vault}" and pattern "${parsed.pathTemplate}".`;
      updateObsidianPreview();
    } else if (els.obsSampleUrl.value.trim()) {
      els.obsSampleFeedback.textContent = "Paste a valid obsidian://open?vault=...&file=... URL.";
    } else {
      els.obsSampleFeedback.textContent = "";
    }
  });

  els.obsVault.addEventListener("input", updateObsidianPreview);
  els.obsTemplate.addEventListener("input", updateObsidianPreview);

  els.obsPresetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      els.obsTemplate.value = btn.dataset.obsPreset || DEFAULT_OBSIDIAN_TEMPLATE;
      updateObsidianPreview();
    });
  });

  els.btnObsSave.addEventListener("click", () => {
    const vault = els.obsVault.value.trim();
    if (!vault) {
      els.obsVault.focus();
      return;
    }
    state.obsidian = {
      vault,
      pathTemplate: els.obsTemplate.value.trim() || DEFAULT_OBSIDIAN_TEMPLATE,
    };
    saveObsidianConfig();
    els.obsidianModal.close();
    if (els.modal.open && state.activeModalId) {
      const box = state.boxes.find((b) => b.id === state.activeModalId);
      if (box) refreshModalObsidianSection(box);
    }
    renderAll();
  });

  els.btnObsDisconnect.addEventListener("click", () => {
    state.obsidian = { vault: "", pathTemplate: DEFAULT_OBSIDIAN_TEMPLATE };
    saveObsidianConfig();
    els.obsidianModal.close();
    if (els.modal.open && state.activeModalId) {
      const box = state.boxes.find((b) => b.id === state.activeModalId);
      if (box) refreshModalObsidianSection(box);
    }
    renderAll();
  });

  els.btnObsCancel.addEventListener("click", () => {
    els.obsidianModal.close();
  });

  els.obsidianModal.addEventListener("click", (e) => {
    if (e.target === els.obsidianModal) els.obsidianModal.close();
  });

  // Export / Import
  els.btnExport.addEventListener("click", exportProgress);
  els.btnImport.addEventListener("click", () => els.importFile.click());
  els.importFile.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) importProgress(file);
    e.target.value = "";
  });
}

async function init() {
  state.progress = loadProgress();
  state.obsidian = loadObsidianConfig();
  bindEvents();

  try {
    const resp = await fetch("./data/boxes.json");
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();

    state.boxes = data.boxes || [];
    state.platforms = data.platforms || {};
    state.generatedAt = data.generatedAt || "";

    // Populate platform multi-select checkboxes
    const platformNames = Object.keys(state.platforms);
    els.msPlatformOptions.innerHTML = platformNames
      .map(
        (name) =>
          `<label class="multi-option"><input type="checkbox" value="${escapeHtml(name)}"> <span>${escapeHtml(name)}</span></label>`
      )
      .join("");

    if (state.generatedAt) {
      els.dataUpdated.textContent = `List synced: ${state.generatedAt.slice(0, 10)}`;
    }

    renderAll();
  } catch (err) {
    els.resultsCount.textContent = "";
    els.boxList.innerHTML = `<div class="empty-state">Failed to load box list (${escapeHtml(err.message)}). If opening locally, serve via HTTP (e.g. <code>python3 -m http.server</code>).</div>`;
  }
}

init();
