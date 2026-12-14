/**
 * Popup UI — only enables effects on allowlisted sites.
 */

const soundSourceSelect = document.getElementById("sound-source");
const effectSelect = document.getElementById("effect");
const intensityInput = document.getElementById("intensity");
const intensityValue = document.getElementById("intensity-value");
const applyBtn = document.getElementById("apply");
const resetBtn = document.getElementById("reset");
const controlsPanel = document.getElementById("controls-panel");
const blockedPanel = document.getElementById("blocked-panel");
const addCurrentBtn = document.getElementById("add-current");
const openSettingsBtn = document.getElementById("open-settings");
const openSettingsBlockedBtn = document.getElementById("open-settings-blocked");

const DEFAULTS = { effect: "none", intensity: 50, preferredSourceId: "auto" };

let activeTab = null;
let currentAllowed = false;

function readForm() {
  return {
    effect: effectSelect.value,
    intensity: Number(intensityInput.value),
    preferredSourceId: soundSourceSelect.value || "auto",
  };
}

function populateSoundSources(soundSources, preferredSourceId) {
  const normalized = FireffectSoundSources.normalizeSources(soundSources);
  soundSourceSelect.replaceChildren();

  const autoOpt = document.createElement("option");
  autoOpt.value = "auto";
  const primaryEnabled = normalized.find((s) => s.enabled !== false);
  autoOpt.textContent = primaryEnabled
    ? `Auto (${primaryEnabled.name})`
    : "Auto (priority order)";
  soundSourceSelect.appendChild(autoOpt);

  for (const src of normalized) {
    const opt = document.createElement("option");
    opt.value = src.id;
    opt.textContent = src.enabled === false ? `${src.name} (disabled)` : src.name;
    soundSourceSelect.appendChild(opt);
  }

  const valid =
    preferredSourceId &&
    (preferredSourceId === "auto" || normalized.some((s) => s.id === preferredSourceId));
  soundSourceSelect.value = valid ? preferredSourceId : "auto";
}

function writeForm(settings, soundSources) {
  effectSelect.value = settings.effect ?? DEFAULTS.effect;
  intensityInput.value = String(settings.intensity ?? DEFAULTS.intensity);
  intensityValue.textContent = intensityInput.value;
  if (soundSources) {
    populateSoundSources(soundSources, settings.preferredSourceId ?? DEFAULTS.preferredSourceId);
  } else {
    soundSourceSelect.value = settings.preferredSourceId ?? DEFAULTS.preferredSourceId;
  }
}

function setAllowedUi(allowed, canQuickAdd) {
  currentAllowed = allowed;
  controlsPanel.hidden = !allowed;
  blockedPanel.hidden = allowed;
  addCurrentBtn.hidden = allowed || !canQuickAdd;
}

function canQuickAddUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function getActiveTab() {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function saveAndApply(settings) {
  if (!activeTab?.id || !currentAllowed) return;

  await browser.runtime.sendMessage({
    type: "save-settings",
    settings,
    tabId: activeTab.id,
    url: activeTab.url,
  });

  await browser.runtime.sendMessage({
    type: "activate-tab",
    tabId: activeTab.id,
    url: activeTab.url,
  });
}

function openSettings() {
  browser.runtime.openOptionsPage();
}

intensityInput.addEventListener("input", () => {
  intensityValue.textContent = intensityInput.value;
});

soundSourceSelect.addEventListener("change", async () => {
  await saveAndApply(readForm());
});

applyBtn.addEventListener("click", async () => {
  await saveAndApply(readForm());
  window.close();
});

resetBtn.addEventListener("click", async () => {
  writeForm(DEFAULTS);
  await saveAndApply(DEFAULTS);
});

openSettingsBtn.addEventListener("click", openSettings);
openSettingsBlockedBtn.addEventListener("click", openSettings);

addCurrentBtn.addEventListener("click", async () => {
  if (!activeTab?.url || !canQuickAddUrl(activeTab.url)) return;

  const host = new URL(activeTab.url).hostname;
  const validation = FireffectSites.validateSiteInput("static", host);
  if (!validation.ok) return;

  const response = await browser.runtime.sendMessage({ type: "get-sites" });
  const sites = Array.isArray(response?.sites) ? response.sites : [];
  const exists = sites.some(
    (site) => site.type === "static" && site.pattern === validation.pattern
  );

  if (!exists) {
    const site = FireffectSites.createSite({
      type: "static",
      pattern: validation.pattern,
    });
    await browser.runtime.sendMessage({
      type: "save-sites",
      sites: [site, ...sites],
    });
  }

  setAllowedUi(true, false);
  await browser.runtime.sendMessage({
    type: "activate-tab",
    tabId: activeTab.id,
    url: activeTab.url,
  });
});

(async () => {
  activeTab = await getActiveTab();
  const url = activeTab?.url || "";
  const check = await browser.runtime.sendMessage({ type: "check-url", url });

  writeForm(check?.settings || DEFAULTS, check?.soundSources);
  setAllowedUi(Boolean(check?.allowed), canQuickAddUrl(url));
})();
