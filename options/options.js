/**
 * Options page — manage sound-effect sources and allowlisted sites.
 */

// --- Allowed sites elements ---
const form = document.getElementById("add-form");
const typeSelect = document.getElementById("site-type");
const patternInput = document.getElementById("site-pattern");
const formHint = document.getElementById("form-hint");
const formError = document.getElementById("form-error");
const siteList = document.getElementById("site-list");
const siteCount = document.getElementById("site-count");
const emptyState = document.getElementById("empty-state");

// --- Sound source elements ---
const sourceList = document.getElementById("source-list");
const sourceCount = document.getElementById("source-count");
const sourceEmptyState = document.getElementById("source-empty-state");
const testWordInput = document.getElementById("test-word");
const testChainBtn = document.getElementById("test-chain-btn");
const testStatus = document.getElementById("test-status");

const sourceForm = document.getElementById("source-form");
const sourceFormHeading = document.getElementById("source-form-heading");
const sourceTypeSelect = document.getElementById("source-type");
const sourceNameInput = document.getElementById("source-name");
const sourceSubmitBtn = document.getElementById("source-submit-btn");
const sourceCancelBtn = document.getElementById("source-cancel-btn");
const sourceError = document.getElementById("source-error");

const configFreesound = document.getElementById("config-freesound");
const fsSortSelect = document.getElementById("fs-sort");
const fsMaxDurationInput = document.getElementById("fs-max-duration");
const fsQuerySuffixInput = document.getElementById("fs-query-suffix");
const fsApiKeyInput = document.getElementById("fs-api-key");

const configUrlTemplate = document.getElementById("config-url-template");
const tplUrlInput = document.getElementById("tpl-url");
const tplMaxDurationInput = document.getElementById("tpl-max-duration");

const configJsonMap = document.getElementById("config-json-map");
const mapModeSelect = document.getElementById("map-mode");
const mapUrlField = document.getElementById("map-url-field");
const mapUrlInput = document.getElementById("map-url");
const mapJsonField = document.getElementById("map-json-field");
const mapJsonInput = document.getElementById("map-json");
const mapMaxDurationInput = document.getElementById("map-max-duration");

const SITE_HINTS = {
  static: [
    "Static examples: ",
    { code: "example.com" },
    ", ",
    { code: "example.com/docs" },
    ", ",
    { code: "https://example.com/app" },
  ],
  regex: [
    "Regex examples: ",
    { code: "^https://([^/]+\\.)?example\\.com/" },
    ", ",
    { code: "https://app\\.example\\.com/.*" },
  ],
};

const DEFAULT_SOURCE_NAMES = {
  freesound: "Freesound (freesound.org)",
  "url-template": "Custom URL Template",
  "json-map": "Custom JSON Sound Map",
};

let sites = [];
let soundSources = [];
let editingSourceId = null;

// --- Helpers ---
function showError(message) {
  formError.hidden = !message;
  formError.textContent = message || "";
}

function showSourceError(message) {
  sourceError.hidden = !message;
  sourceError.textContent = message || "";
}

function setTestStatus(message, kind = "") {
  testStatus.hidden = !message;
  testStatus.textContent = message || "";
  testStatus.className = kind ? `status ${kind}` : "status";
}

function updateHint() {
  const parts = SITE_HINTS[typeSelect.value] || SITE_HINTS.static;
  formHint.replaceChildren();
  for (const part of parts) {
    if (typeof part === "string") {
      formHint.appendChild(document.createTextNode(part));
    } else {
      const code = document.createElement("code");
      code.textContent = part.code;
      formHint.appendChild(code);
    }
  }
  patternInput.placeholder =
    typeSelect.value === "regex" ? "^https://example\\.com/.*" : "example.com";
}

// --- Sites management ---
function renderSites() {
  siteList.replaceChildren();
  siteCount.textContent = String(sites.length);
  emptyState.hidden = sites.length > 0;

  for (const site of sites) {
    const li = document.createElement("li");
    li.className = "site-item";

    const badge = document.createElement("span");
    badge.className = `badge ${site.type === "regex" ? "regex" : ""}`;
    badge.textContent = site.type === "regex" ? "Regex" : "Static";

    const pattern = document.createElement("span");
    pattern.className = "pattern";
    pattern.textContent = site.pattern;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn danger sm";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => removeSite(site.id));

    li.append(badge, pattern, removeBtn);
    siteList.appendChild(li);
  }
}

async function loadSites() {
  const response = await browser.runtime.sendMessage({ type: "get-sites" });
  sites = Array.isArray(response?.sites) ? response.sites : [];
  renderSites();
}

async function persistSites(nextSites) {
  sites = nextSites;
  await browser.runtime.sendMessage({ type: "save-sites", sites });
  renderSites();
}

async function removeSite(id) {
  await persistSites(sites.filter((site) => site.id !== id));
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showError("");

  const type = typeSelect.value === "regex" ? "regex" : "static";
  const validation = FireffectSites.validateSiteInput(type, patternInput.value);
  if (!validation.ok) {
    showError(validation.error);
    return;
  }

  const duplicate = sites.some(
    (site) => site.type === type && site.pattern === validation.pattern
  );
  if (duplicate) {
    showError("That address is already in the list.");
    return;
  }

  const site = FireffectSites.createSite({
    type,
    pattern: validation.pattern,
  });

  await persistSites([site, ...sites]);
  patternInput.value = "";
  patternInput.focus();
});

typeSelect.addEventListener("change", () => {
  showError("");
  updateHint();
});

// --- Sound sources management ---
function updateSourceConfigVisibility() {
  const type = sourceTypeSelect.value;
  configFreesound.hidden = type !== "freesound";
  configUrlTemplate.hidden = type !== "url-template";
  configJsonMap.hidden = type !== "json-map";

  const isUrlMap = mapModeSelect.value === "url";
  mapUrlField.hidden = !isUrlMap;
  mapJsonField.hidden = isUrlMap;

  if (!editingSourceId) {
    sourceNameInput.placeholder = DEFAULT_SOURCE_NAMES[type] || "Sound source";
  }
}

function resetSourceForm() {
  editingSourceId = null;
  sourceFormHeading.textContent = "Add sound source";
  sourceSubmitBtn.textContent = "Add source";
  sourceCancelBtn.hidden = true;
  sourceTypeSelect.disabled = false;
  sourceTypeSelect.value = "freesound";
  sourceNameInput.value = "";

  fsSortSelect.value = "relevance";
  fsMaxDurationInput.value = "3.5";
  fsQuerySuffixInput.value = "";
  fsApiKeyInput.value = "";

  tplUrlInput.value = "";
  tplMaxDurationInput.value = "5";

  mapModeSelect.value = "inline";
  mapUrlInput.value = "";
  mapJsonInput.value = "";
  mapMaxDurationInput.value = "5";

  showSourceError("");
  updateSourceConfigVisibility();
  renderSources();
}

function startEditSource(source) {
  editingSourceId = source.id;
  sourceFormHeading.textContent = `Edit "${source.name}"`;
  sourceSubmitBtn.textContent = "Save changes";
  sourceCancelBtn.hidden = false;
  sourceTypeSelect.value = source.type;
  sourceTypeSelect.disabled = true;
  sourceNameInput.value = source.name;

  const cfg = source.config || {};
  if (source.type === "freesound") {
    fsSortSelect.value = cfg.sort || "relevance";
    fsMaxDurationInput.value = String(cfg.maxDuration ?? 3.5);
    fsQuerySuffixInput.value = cfg.querySuffix || "";
    fsApiKeyInput.value = cfg.apiKey || "";
  } else if (source.type === "url-template") {
    tplUrlInput.value = cfg.urlTemplate || "";
    tplMaxDurationInput.value = String(cfg.maxDuration ?? 5);
  } else if (source.type === "json-map") {
    mapModeSelect.value = cfg.mode === "url" ? "url" : "inline";
    mapUrlInput.value = cfg.manifestUrl || "";
    mapJsonInput.value =
      cfg.entries && Object.keys(cfg.entries).length
        ? JSON.stringify(cfg.entries, null, 2)
        : "";
    mapMaxDurationInput.value = String(cfg.maxDuration ?? 5);
  }

  showSourceError("");
  updateSourceConfigVisibility();
  renderSources();
  sourceForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
  sourceNameInput.focus();
}

function readSourceFormInput() {
  const type = sourceTypeSelect.value;
  const name = sourceNameInput.value.trim() || DEFAULT_SOURCE_NAMES[type] || "";

  if (type === "freesound") {
    return {
      type,
      name,
      config: {
        baseUrl: "https://freesound.org",
        sort: fsSortSelect.value,
        maxDuration: Number(fsMaxDurationInput.value),
        querySuffix: fsQuerySuffixInput.value.trim(),
        apiKey: fsApiKeyInput.value.trim(),
      },
    };
  }

  if (type === "url-template") {
    return {
      type,
      name,
      config: {
        urlTemplate: tplUrlInput.value.trim(),
        maxDuration: Number(tplMaxDurationInput.value),
      },
    };
  }

  if (type === "json-map") {
    return {
      type,
      name,
      config: {
        mode: mapModeSelect.value === "url" ? "url" : "inline",
        manifestUrl: mapUrlInput.value.trim(),
        entriesJson: mapJsonInput.value.trim(),
        maxDuration: Number(mapMaxDurationInput.value),
      },
    };
  }

  return { type, name, config: {} };
}

async function runSoundTest(sourceId = null) {
  const word = (testWordInput.value || "ring").trim().toLowerCase();
  if (!word) {
    setTestStatus("Enter a test word first (for example: ring, boom, meow).", "err");
    return;
  }

  const label = sourceId
    ? soundSources.find((s) => s.id === sourceId)?.name || "source"
    : "active sources";
  setTestStatus(`Testing "${word}" using ${label}…`);

  try {
    const result = await browser.runtime.sendMessage({
      type: "resolve-sound",
      word,
      sourceId,
      bypassCache: true,
    });

    if (!result?.ok) {
      setTestStatus(`Failed for "${word}": ${result?.error || "No match found."}`, "err");
      return;
    }

    const playback = await FireffectSoundEngine.playResolved(result);
    if (!playback.ok) {
      setTestStatus(`Loaded from ${result.sourceName}, but playback failed: ${playback.error}`, "err");
      return;
    }

    if (result.kind === "audio") {
      const author = result.author ? ` by ${result.author}` : "";
      const dur = result.duration ? ` (${Number(result.duration).toFixed(1)}s)` : "";
      setTestStatus(
        `Played "${result.title || word}"${author}${dur} via ${result.sourceName}.`,
        "ok"
      );
    } else {
      setTestStatus(`Played synthesized "${result.soundId || word}" via ${result.sourceName}.`, "ok");
    }
  } catch (err) {
    setTestStatus(`Test error: ${err?.message || "Could not contact background script."}`, "err");
  }
}

async function persistSources(nextSources) {
  const response = await browser.runtime.sendMessage({
    type: "save-sound-sources",
    soundSources: nextSources,
  });
  soundSources = Array.isArray(response?.soundSources) ? response.soundSources : nextSources;
  renderSources();
}

async function toggleSource(id, enabled) {
  const next = soundSources.map((src) => (src.id === id ? { ...src, enabled } : src));
  await persistSources(next);
}

async function moveSource(index, delta) {
  const target = index + delta;
  if (target < 0 || target >= soundSources.length) return;
  const next = [...soundSources];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  await persistSources(next);
}

async function removeSource(id) {
  if (editingSourceId === id) {
    resetSourceForm();
  }
  const next = soundSources.filter((src) => src.id !== id);
  await persistSources(next);
}

function renderSources() {
  sourceList.replaceChildren();
  const enabledCount = soundSources.filter((s) => s.enabled !== false).length;
  sourceCount.textContent = `${enabledCount}/${soundSources.length} active`;
  sourceEmptyState.hidden = soundSources.length > 0;

  soundSources.forEach((source, index) => {
    const li = document.createElement("li");
    li.className = "source-item";
    if (source.enabled === false) li.classList.add("disabled");
    if (editingSourceId === source.id) li.classList.add("editing");

    const main = document.createElement("div");
    main.className = "source-main";

    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.className = "source-toggle";
    toggle.checked = source.enabled !== false;
    toggle.title = source.enabled !== false ? "Disable source" : "Enable source";
    toggle.setAttribute("aria-label", `Enable ${source.name}`);
    toggle.addEventListener("change", () => toggleSource(source.id, toggle.checked));

    const info = document.createElement("div");
    info.className = "source-info";

    const titleRow = document.createElement("div");
    titleRow.className = "source-title-row";

    const priority = document.createElement("span");
    priority.className = "source-priority";
    priority.textContent = `#${index + 1}`;

    const badge = document.createElement("span");
    badge.className = `badge ${source.type}`;
    badge.textContent =
      FireffectSoundSources.SOURCE_TYPES[source.type]?.label || source.type;

    const name = document.createElement("span");
    name.className = "source-name";
    name.textContent = source.name;

    titleRow.append(priority, badge, name);

    const summary = document.createElement("span");
    summary.className = "source-summary";
    summary.textContent = FireffectSoundSources.formatSourceSummary(source);

    info.append(titleRow, summary);
    main.append(toggle, info);

    const actions = document.createElement("div");
    actions.className = "source-actions";

    const upBtn = document.createElement("button");
    upBtn.type = "button";
    upBtn.className = "btn ghost icon-btn";
    upBtn.textContent = "↑";
    upBtn.title = "Move higher priority";
    upBtn.disabled = index === 0;
    upBtn.addEventListener("click", () => moveSource(index, -1));

    const downBtn = document.createElement("button");
    downBtn.type = "button";
    downBtn.className = "btn ghost icon-btn";
    downBtn.textContent = "↓";
    downBtn.title = "Move lower priority";
    downBtn.disabled = index === soundSources.length - 1;
    downBtn.addEventListener("click", () => moveSource(index, 1));

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "btn ghost sm";
    testBtn.textContent = "Test";
    testBtn.addEventListener("click", () => runSoundTest(source.id));

    actions.append(upBtn, downBtn, testBtn);

    if (source.type !== "builtin-synth") {
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn ghost sm";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => startEditSource(source));
      actions.appendChild(editBtn);
    }

    if (!source.builtIn) {
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "btn danger sm";
      removeBtn.textContent = "Remove";
      removeBtn.addEventListener("click", () => removeSource(source.id));
      actions.appendChild(removeBtn);
    }

    li.append(main, actions);
    sourceList.appendChild(li);
  });
}

async function loadSources() {
  const response = await browser.runtime.sendMessage({ type: "get-sound-sources" });
  soundSources = FireffectSoundSources.normalizeSources(response?.soundSources);
  renderSources();
}

sourceTypeSelect.addEventListener("change", () => {
  showSourceError("");
  updateSourceConfigVisibility();
});

mapModeSelect.addEventListener("change", () => {
  showSourceError("");
  updateSourceConfigVisibility();
});

sourceCancelBtn.addEventListener("click", () => {
  resetSourceForm();
});

testChainBtn.addEventListener("click", () => {
  runSoundTest(null);
});

sourceForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  showSourceError("");

  const input = readSourceFormInput();
  const validation = FireffectSoundSources.validateSourceInput(input);
  if (!validation.ok) {
    showSourceError(validation.error);
    return;
  }

  if (editingSourceId) {
    const next = soundSources.map((src) =>
      src.id === editingSourceId
        ? {
            ...src,
            name: validation.source.name,
            config: validation.source.config,
          }
        : src
    );
    await persistSources(next);
    setTestStatus(`Updated "${validation.source.name}".`, "ok");
    resetSourceForm();
    return;
  }

  const created = FireffectSoundSources.createSource({
    type: validation.source.type,
    name: validation.source.name,
    enabled: true,
    config: validation.source.config,
  });

  // Insert newly added source at top priority (before Built-in Synthesizer fallback).
  await persistSources([created, ...soundSources]);
  setTestStatus(`Added "${created.name}" as priority #1.`, "ok");
  resetSourceForm();
});

// --- Init ---
updateHint();
updateSourceConfigVisibility();
loadSites();
loadSources();
