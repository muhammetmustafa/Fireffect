/**
 * Background script — allowlist gate, settings, and content-script injection.
 */

const DEFAULT_SETTINGS = {
  effect: "none",
  intensity: 50,
};

const DEFAULT_SITES = [];

async function getState() {
  const result = await browser.storage.local.get(["settings", "sites"]);
  return {
    settings: result.settings || DEFAULT_SETTINGS,
    sites: Array.isArray(result.sites) ? result.sites : DEFAULT_SITES,
  };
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
      "content/sound-engine.js",
      "content/scanner.js",
      "content/content.js",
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
  const result = await browser.storage.local.get(["settings", "sites"]);
  const patch = {};
  if (!result.settings) patch.settings = DEFAULT_SETTINGS;
  if (!Array.isArray(result.sites)) patch.sites = DEFAULT_SITES;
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
  if (areaName !== "local" || !changes.sites) return;
  const tabs = await browser.tabs.query({});
  for (const tab of tabs) {
    if (tab.id != null && tab.url) {
      activateTabIfAllowed(tab.id, tab.url);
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
    browser.storage.local.set({ settings: message.settings }).then(async () => {
      sendResponse({ ok: true });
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

  if (message.type === "check-url") {
    getState().then((state) => {
      const allowed = FireffectSites.urlAllowed(message.url, state.sites);
      sendResponse({ allowed, settings: state.settings, sites: state.sites });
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
