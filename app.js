"use strict";

const STORAGE_KEY = "oscp_tracker_v1";

const state = {
  boxes: [],
  platforms: {},
  generatedAt: "",
  progress: {}, // { [boxId]: { done: bool, mastery: ""|"no_hints"|"learned"|"try_harder", notes: string } }
  filters: {
    search: "",
    platforms: new Set(),
    categories: new Set(),
    difficulties: new Set(),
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
  btnRandomDetails: document.getElementById("btn-random-details"),
  btnRandom: document.getElementById("btn-random"),
  btnRandomClose: document.getElementById("btn-random-close"),

  resultsCount: document.getElementById("results-count"),
  boxList: document.getElementById("box-list"),
  dataUpdated: document.getElementById("data-updated"),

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
  modalNotes: document.getElementById("modal-notes"),
  modalSaveStatus: document.getElementById("modal-save-status"),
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

function getBoxEntry(boxId) {
  return state.progress[boxId] || { done: false, mastery: "", notes: "" };
}

function updateBoxEntry(boxId, patch) {
  const prev = getBoxEntry(boxId);
  const next = { ...prev, ...patch };
  if (!next.done && !next.mastery && !next.notes.trim()) {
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

function badgesHtml(box) {
  const parts = [
    `<span class="badge badge-cat">${escapeHtml(box.category)}</span>`,
    `<span class="badge ${difficultyClass(box.difficulty)}">${escapeHtml(box.difficulty)}</span>`,
  ];
  if (box.tag) {
    parts.push(`<span class="badge badge-tag">${escapeHtml(box.tag)}</span>`);
  }
  return parts.join("");
}

function matchesFilters(box, filters) {
  const entry = getBoxEntry(box.id);

  if (filters.platforms.size > 0 && !filters.platforms.has(box.platform)) return false;
  if (filters.categories.size > 0 && !filters.categories.has(box.category)) return false;
  if (filters.difficulties.size > 0 && !filters.difficulties.has(box.difficulty)) return false;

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
    f.status
  );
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

  const values = Array.from(selectedSet);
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
            <span class="badges">${badgesHtml(box)}</span>
          </div>
          <select class="mastery-select" data-mastery="${escapeHtml(entry.mastery)}" aria-label="Mastery for ${escapeHtml(box.name)}">
            <option value="" ${entry.mastery === "" ? "selected" : ""}>— Mastery —</option>
            <option value="no_hints" ${entry.mastery === "no_hints" ? "selected" : ""}>No Hints Needed</option>
            <option value="learned" ${entry.mastery === "learned" ? "selected" : ""}>Learned Something</option>
            <option value="try_harder" ${entry.mastery === "try_harder" ? "selected" : ""}>Try Harder</option>
          </select>
          <button
            type="button"
            class="btn note-btn ${hasNote ? "has-note" : ""}"
            title="${hasNote ? "View or edit notes" : "Add notes"}"
          >${hasNote ? "Notes ●" : "Notes"}</button>
        </div>
      `);
    }

    html.push(`</section>`);
  }

  els.boxList.innerHTML = html.join("");
}

function renderAll() {
  renderProgress();
  renderList();
}

function resetRandomCard() {
  state.lastRandomId = null;
  els.randomCard.classList.add("is-idle");
  els.randomIdle.hidden = false;
  els.randomResult.hidden = true;
  els.randomPlatformLink.hidden = true;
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
  els.btnRandomDetails.hidden = false;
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
  els.modalNotes.value = entry.notes || "";
  els.modalSaveStatus.textContent = "";

  els.modal.showModal();
  if (focusNotes) {
    els.modalNotes.focus();
  }
}

function exportProgress() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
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
    renderList();
  });

  // Close modal when clicking backdrop
  els.modal.addEventListener("click", (e) => {
    if (e.target === els.modal) els.modal.close();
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
