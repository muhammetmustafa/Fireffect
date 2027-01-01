/**
 * Background script — allowlist gate, settings, sound sources, and content-script injection.
 */

const DEFAULT_SETTINGS = {
  effect: "none",
  intensity: 50,
  preferredSourceId: "auto",
};

const DEFAULT_SITES = [];

async function getState() {
  const result = await browser.storage.local.get(["settings", "sites", "soundSources"]);
  const settings = {
    ...DEFAULT_SETTINGS,
    ...(result.settings || {}),
  };
  const sites = Array.isArray(result.sites) ? result.sites : DEFAULT_SITES;
  const soundSources = FireffectSoundSources.normalizeSources(result.soundSources);
  return { settings, sites, soundSources };
}

function isInjectableUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function ensureContentScript(tabId) {
  await browser.scripting.executeScript({
    target: { tabId },
    files: [
      "shared/sound-sense.js",
      "content/sound-engine.js",
      "content/scanner.js",
      "content/content.js",
      "shared/currencies.js",
      "shared/money-parser.js",
      "content/money-scanner.js",
      "shared/ship-parts.js",
      "shared/ship-meshes.js",
      "content/ship-viewer.js",
      "content/ship-scanner.js",
      "shared/footnote-parser.js",
      "content/footnote-scanner.js",
    ],
  });
  await browser.scripting.insertCSS({
    target: { tabId },
    files: ["content/content.css"],
  });
}

async function applyToTab(tabId, settings) {
  try {
    await browser.tabs.sendMessage(tabId, {
      type: "apply-effect",
      effect: settings.effect,
      intensity: settings.intensity,
    });
  } catch {
    // Content script not ready yet.
  }
}

async function getCurrencySettings() {
  const result = await browser.storage.local.get("currencySettings");
  return FireffectCurrencies.normalizeSettings(result.currencySettings);
}

async function getShipPartSettings() {
  const result = await browser.storage.local.get("shipPartSettings");
  return FireffectShipParts.normalizeSettings(result.shipPartSettings);
}

async function getFootnoteSettings() {
  const result = await browser.storage.local.get("footnoteSettings");
  return FireffectFootnotes.normalizeSettings(result.footnoteSettings);
}

/** Settings plus exchange rates; rates are not fetched while the feature is off. */
async function getCurrencyConfig({ force = false } = {}) {
  const settings = await getCurrencySettings();
  if (!settings.enabled && !force) return { settings, rates: null };
  const { rates, date, source, error } = await FireffectCurrencyRates.getRates({ force });
  return { settings, rates, date, source, error };
}

async function broadcastCurrencyUpdated() {
  const tabs = await browser.tabs.query({});
  for (const tab of tabs) {
    if (tab.id == null) continue;
    browser.tabs.sendMessage(tab.id, { type: "currency-updated" }).catch(() => {
      // Tab does not have the content script injected.
    });
  }
}

async function broadcastShipPartsUpdated() {
  const tabs = await browser.tabs.query({});
  for (const tab of tabs) {
    if (tab.id == null) continue;
    browser.tabs.sendMessage(tab.id, { type: "ship-parts-updated" }).catch(() => {
      // Tab does not have the content script injected.
    });
  }
}

async function broadcastFootnotesUpdated() {
  const tabs = await browser.tabs.query({});
  for (const tab of tabs) {
    if (tab.id == null) continue;
    browser.tabs.sendMessage(tab.id, { type: "footnotes-updated" }).catch(() => {
      // Tab does not have the content script injected.
    });
  }
}

async function broadcastSourcesUpdated(soundSources) {
  const extraWords = await FireffectSoundResolver.collectExtraWords(soundSources);
  const tabs = await browser.tabs.query({});
  for (const tab of tabs) {
    if (tab.id == null) continue;
    try {
      await browser.tabs.sendMessage(tab.id, {
        type: "sources-updated",
        extraWords,
      });
    } catch {
      // Tab does not have the content script injected.
    }
  }
}

async function activateTabIfAllowed(tabId, url) {
  if (!isInjectableUrl(url)) return { allowed: false };

  const { settings, sites } = await getState();
  if (!FireffectSites.urlAllowed(url, sites)) {
    return { allowed: false };
  }

  try {
    await ensureContentScript(tabId);
    await applyToTab(tabId, settings);
    return { allowed: true, settings };
  } catch {
    return { allowed: false, error: "inject-failed" };
  }
}

browser.runtime.onInstalled.addListener(async () => {
  const result = await browser.storage.local.get(["settings", "sites", "soundSources"]);
  const patch = {};
  if (!result.settings) {
    patch.settings = DEFAULT_SETTINGS;
  } else if (result.settings.preferredSourceId === undefined) {
    patch.settings = { ...DEFAULT_SETTINGS, ...result.settings };
  }
  if (!Array.isArray(result.sites)) {
    patch.sites = DEFAULT_SITES;
  }
  if (!Array.isArray(result.soundSources) || result.soundSources.length === 0) {
    patch.soundSources = FireffectSoundSources.createDefaultSources();
  }
  if (Object.keys(patch).length) {
    await browser.storage.local.set(patch);
  }
});

browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete") return;
  const url = changeInfo.url || tab.url;
  if (!url) return;
  activateTabIfAllowed(tabId, url);
});

browser.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== "local") return;

  if (changes.sites) {
    const tabs = await browser.tabs.query({});
    for (const tab of tabs) {
      if (tab.id != null && tab.url) {
        activateTabIfAllowed(tab.id, tab.url);
      }
    }
  }

  if (changes.currencySettings) {
    broadcastCurrencyUpdated();
  }

  if (changes.shipPartSettings) {
    broadcastShipPartsUpdated();
  }

  if (changes.footnoteSettings) {
    broadcastFootnotesUpdated();
  }

  if (changes.soundSources || changes.settings) {
    const prevPref = changes.settings?.oldValue?.preferredSourceId;
    const nextPref = changes.settings?.newValue?.preferredSourceId;
    if (changes.soundSources || prevPref !== nextPref) {
      FireffectSoundResolver.clearCache();
      const { soundSources } = await getState();
      await broadcastSourcesUpdated(soundSources);
    }
  }
});

browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "get-state") {
    getState().then((state) => sendResponse(state));
    return true;
  }

  if (message.type === "get-settings") {
    getState().then((state) => sendResponse({ settings: state.settings }));
    return true;
  }

  if (message.type === "save-settings") {
    getState().then(async (state) => {
      const nextSettings = {
        ...DEFAULT_SETTINGS,
        ...state.settings,
        ...(message.settings || {}),
      };
      await browser.storage.local.set({ settings: nextSettings });
      sendResponse({ ok: true, settings: nextSettings });
      if (message.tabId && message.url) {
        await activateTabIfAllowed(message.tabId, message.url);
      }
    });
    return true;
  }

  if (message.type === "get-sites") {
    getState().then((state) => sendResponse({ sites: state.sites }));
    return true;
  }

  if (message.type === "save-sites") {
    browser.storage.local.set({ sites: message.sites }).then(() => {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message.type === "get-sound-sources") {
    getState().then((state) =>
      sendResponse({
        soundSources: state.soundSources,
        preferredSourceId: state.settings.preferredSourceId || "auto",
      })
    );
    return true;
  }

  if (message.type === "save-sound-sources") {
    const normalized = FireffectSoundSources.normalizeSources(message.soundSources);
    getState().then(async (state) => {
      const patch = { soundSources: normalized };
      const pref = state.settings.preferredSourceId || "auto";
      if (pref !== "auto" && !normalized.some((s) => s.id === pref)) {
        patch.settings = { ...state.settings, preferredSourceId: "auto" };
      }
      await browser.storage.local.set(patch);
      FireffectSoundResolver.clearCache();
      sendResponse({ ok: true, soundSources: normalized });
    });
    return true;
  }

  if (message.type === "get-sound-config") {
    getState().then(async (state) => {
      const extraWords = await FireffectSoundResolver.collectExtraWords(state.soundSources);
      sendResponse({
        extraWords,
        preferredSourceId: state.settings.preferredSourceId || "auto",
      });
    });
    return true;
  }

  if (message.type === "resolve-sound") {
    getState().then(async (state) => {
      const result = await FireffectSoundResolver.resolveSound(
        message.word,
        state.soundSources,
        {
          preferredSourceId: state.settings.preferredSourceId || "auto",
          onlySourceId: message.sourceId || null,
          bypassCache: Boolean(message.bypassCache),
        }
      );
      sendResponse(result);
    });
    return true;
  }

  if (message.type === "get-currency-config") {
    getCurrencyConfig().then(sendResponse);
    return true;
  }

  if (message.type === "get-ship-part-config") {
    getShipPartSettings().then((settings) => sendResponse({ settings }));
    return true;
  }

  if (message.type === "get-footnote-config") {
    getFootnoteSettings().then((settings) => sendResponse({ settings }));
    return true;
  }

  if (message.type === "save-footnote-settings") {
    const footnoteSettings = FireffectFootnotes.normalizeSettings(message.settings);
    browser.storage.local.set({ footnoteSettings }).then(() => {
      sendResponse({ ok: true, settings: footnoteSettings });
    });
    return true;
  }

  if (message.type === "save-ship-part-settings") {
    const shipPartSettings = FireffectShipParts.normalizeSettings(message.settings);
    browser.storage.local.set({ shipPartSettings }).then(() => {
      sendResponse({ ok: true, settings: shipPartSettings });
    });
    return true;
  }

  if (message.type === "save-currency-settings") {
    const currencySettings = FireffectCurrencies.normalizeSettings(message.settings);
    browser.storage.local.set({ currencySettings }).then(() => {
      sendResponse({ ok: true, settings: currencySettings });
    });
    return true;
  }

  if (message.type === "refresh-currency-rates") {
    getCurrencyConfig({ force: true }).then((config) => {
      sendResponse(config);
      if (!config.error) broadcastCurrencyUpdated();
    });
    return true;
  }

  if (message.type === "check-url") {
    getState().then((state) => {
      const allowed = FireffectSites.urlAllowed(message.url, state.sites);
      sendResponse({
        allowed,
        settings: state.settings,
        sites: state.sites,
        soundSources: state.soundSources,
      });
    });
    return true;
  }

  if (message.type === "activate-tab") {
    activateTabIfAllowed(message.tabId, message.url).then((result) => {
      sendResponse(result);
    });
    return true;
  }

  return false;
});
