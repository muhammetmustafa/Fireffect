/**
 * Content script — visual effects + sound-word scanning on allowlisted pages.
 */

(() => {
  const STYLE_ID = "fireffect-style";
  const ROOT_ATTR = "data-fireffect";

  const EFFECTS = {
    none: () => "",
    grayscale: (intensity) => {
      const amount = Math.round(intensity);
      return `filter: grayscale(${amount}%);`;
    },
    sepia: (intensity) => {
      const amount = Math.round(intensity);
      return `filter: sepia(${amount}%);`;
    },
    blur: (intensity) => {
      const px = (intensity / 100) * 8;
      return `filter: blur(${px.toFixed(2)}px);`;
    },
    contrast: (intensity) => {
      const amount = 50 + intensity;
      return `filter: contrast(${amount}%);`;
    },
    invert: (intensity) => {
      const amount = Math.round(intensity);
      return `filter: invert(${amount}%);`;
    },
  };

  function ensureStyleEl() {
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = STYLE_ID;
      document.documentElement.appendChild(el);
    }
    return el;
  }

  function applyEffect(effect, intensity) {
    const root = document.documentElement;
    const styleEl = ensureStyleEl();

    if (!effect || effect === "none") {
      root.removeAttribute(ROOT_ATTR);
      styleEl.textContent = "";
      return;
    }

    const css = EFFECTS[effect]?.(intensity) ?? "";
    root.setAttribute(ROOT_ATTR, effect);
    styleEl.textContent = css
      ? `html[${ROOT_ATTR}="${effect}"] { ${css} }`
      : "";
  }

  async function loadAndApply() {
    try {
      const response = await browser.runtime.sendMessage({ type: "get-settings" });
      const settings = response?.settings;
      if (settings) {
        applyEffect(settings.effect, settings.intensity);
      }
    } catch {
      // Extension context may be unavailable.
    }
  }

  if (!globalThis.__fireffectInitialized) {
    globalThis.__fireffectInitialized = true;
    browser.runtime.onMessage.addListener((message) => {
      if (message.type === "apply-effect") {
        applyEffect(message.effect, message.intensity);
      }
      if (message.type === "rescan-sounds") {
        globalThis.FireffectScanner?.rescan();
      }
      if (message.type === "sources-updated") {
        globalThis.FireffectSoundEngine?.clearCache();
        globalThis.FireffectScanner?.applyExtraWords(message.extraWords || []);
      }
    });
  }

  loadAndApply();
})();
