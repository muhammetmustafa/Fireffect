/**
 * Finds sound-effect words in page text, keeps only sound uses, marks them, and plays SFX on hover.
 */
(() => {
  if (globalThis.__fireffectScannerInitialized) {
    globalThis.FireffectScanner?.rescan();
    return;
  }
  globalThis.__fireffectScannerInitialized = true;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const MARK_CLASS = "fireffect-sfx";
  const SKIP_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "TEXTAREA",
    "INPUT",
    "SELECT",
    "OPTION",
    "CODE",
    "PRE",
    "SVG",
    "MATH",
    "HEAD",
    "TITLE",
    "BUTTON",
  ]);

  const BLOCK_TAGS = new Set([
    "P",
    "LI",
    "TD",
    "TH",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "BLOCKQUOTE",
    "FIGCAPTION",
    "DD",
    "DT",
    "DIV",
    "SECTION",
    "ARTICLE",
    "MAIN",
    "ASIDE",
    "HEADER",
    "FOOTER",
    "NAV",
    "BODY",
    "FIGURE",
    "DETAILS",
    "SUMMARY",
    "LABEL",
    "LEGEND",
    "CAPTION",
  ]);

  const ICON_PATH =
    "M2.5 6.5v3h2.2L8 12.5V3.5L4.7 6.5H2.5zm7.1-1.2a3.2 3.2 0 0 1 0 5.4l.9 1a4.5 4.5 0 0 0 0-7.4l-.9 1zm1.7-2.1a5.8 5.8 0 0 1 0 9.6l.95.95a7.2 7.2 0 0 0 0-11.5l-.95.95z";

  let wordPattern = null;
  let scanQueued = false;
  let observer = null;

  function getPattern() {
    if (!wordPattern && globalThis.FireffectSoundEngine) {
      wordPattern = globalThis.FireffectSoundEngine.buildWordPattern();
    }
    return wordPattern;
  }

  function rebuildPattern() {
    wordPattern = null;
  }

  function shouldSkipElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.classList?.contains(MARK_CLASS)) return true;
    if (el.isContentEditable) return true;
    if (el.closest?.(`.${MARK_CLASS}, .fireffect-money, .fireffect-ship, .fireffect-fn`)) return true;
    return false;
  }

  function createIconSvg() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "fireffect-sfx-icon");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("fill", "currentColor");
    path.setAttribute("d", ICON_PATH);
    svg.appendChild(path);
    return svg;
  }

  function createMark(matchedText) {
    const soundId = globalThis.FireffectSoundEngine.resolveSoundId(matchedText);
    const wrap = document.createElement("span");
    wrap.className = MARK_CLASS;
    wrap.dataset.fireffectSound = matchedText.toLowerCase();
    wrap.dataset.fireffectSoundId = soundId || "";
    wrap.title = `Hover to play: ${matchedText}`;

    const textSpan = document.createElement("span");
    textSpan.className = "fireffect-sfx-text";
    textSpan.textContent = matchedText;

    wrap.append(createIconSvg(), textSpan);

    wrap.addEventListener("pointerenter", () => {
      globalThis.FireffectSoundEngine?.play(matchedText, wrap);
    });

    return wrap;
  }

  function contextBlock(textNode) {
    let el = textNode.parentElement;
    while (el && el !== document.body && !BLOCK_TAGS.has(el.tagName)) {
      el = el.parentElement;
    }
    return el || textNode.parentElement;
  }

  /** Block text plus the offset of this text node, so split markup still has context. */
  function contextForNode(textNode) {
    const block = contextBlock(textNode);
    const fallback = { text: textNode.nodeValue || "", start: 0 };
    if (!block) return fallback;

    let start = 0;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node === textNode) {
        return { text: block.textContent || "", start };
      }
      start += node.nodeValue.length;
    }
    return fallback;
  }

  function isSoundMatch(matchedText, context) {
    if (!globalThis.FireffectSoundSense) return true;
    return globalThis.FireffectSoundSense.isSoundUse(matchedText, context.text, context.start);
  }

  function processTextNode(textNode) {
    const pattern = getPattern();
    if (!pattern) return;

    const text = textNode.nodeValue;
    if (!text || !pattern.test(text)) return;
    pattern.lastIndex = 0;

    const parent = textNode.parentNode;
    if (!parent || shouldSkipElement(parent)) return;

    const context = contextForNode(textNode);
    const frag = document.createDocumentFragment();
    let lastIndex = 0;
    let match;
    let found = false;

    while ((match = pattern.exec(text)) !== null) {
      const useSound = isSoundMatch(match[0], {
        text: context.text,
        start: context.start + match.index,
      });
      if (!useSound) continue;

      found = true;
      if (match.index > lastIndex) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      frag.appendChild(createMark(match[0]));
      lastIndex = match.index + match[0].length;
    }

    if (!found) return;
    if (lastIndex < text.length) {
      frag.appendChild(document.createTextNode(text.slice(lastIndex)));
    }

    parent.replaceChild(frag, textNode);
  }

  function walk(node) {
    if (!node) return;

    if (node.nodeType === Node.TEXT_NODE) {
      processTextNode(node);
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (shouldSkipElement(node)) return;

    const children = Array.from(node.childNodes);
    for (const child of children) {
      walk(child);
    }
  }

  function scanDocument() {
    if (!globalThis.FireffectSoundEngine || !document.body) return;
    walk(document.body);
  }

  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      scanDocument();
    });
  }

  function applyExtraWords(extraWords) {
    globalThis.FireffectSoundEngine?.setExtraWords(extraWords);
    rebuildPattern();
    queueScan();
  }

  async function syncSoundConfig() {
    try {
      const config = await browser.runtime.sendMessage({ type: "get-sound-config" });
      if (Array.isArray(config?.extraWords) && config.extraWords.length > 0) {
        applyExtraWords(config.extraWords);
      }
    } catch {
      // Background context unavailable.
    }
  }

  function startObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type !== "childList" && mutation.type !== "characterData") continue;
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE && node.classList?.contains(MARK_CLASS)) {
            continue;
          }
          if (
            node.nodeType === Node.ELEMENT_NODE &&
            node.querySelector?.("." + MARK_CLASS) &&
            mutation.target?.closest?.("." + MARK_CLASS)
          ) {
            continue;
          }
          queueScan();
          return;
        }
        if (mutation.type === "characterData") {
          queueScan();
          return;
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  function init() {
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", init, { once: true });
      return;
    }
    scanDocument();
    startObserver();
    syncSoundConfig();
  }

  init();
  globalThis.FireffectScanner = {
    rescan: queueScan,
    applyExtraWords,
  };
})();
