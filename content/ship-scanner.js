/**
 * Finds ship-part words on the page, highlights them, and shows a 3D preview on hover.
 */
(() => {
  if (globalThis.FireffectShipScanner) {
    globalThis.FireffectShipScanner.reload();
    return;
  }

  const MARK_CLASS = "fireffect-ship";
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
    "CANVAS",
  ]);

  let enabled = false;
  let scanQueued = false;
  let observer = null;

  function shouldSkipElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.id === "fireffect-ship-viewer-host") return true;
    if (el.classList?.contains(MARK_CLASS)) return true;
    if (el.isContentEditable) return true;
    if (el.closest?.(`.${MARK_CLASS}, .fireffect-sfx, .fireffect-money, .fireffect-fn, #fireffect-ship-viewer-host`)) {
      return true;
    }
    return false;
  }

  function createMark(matchedText, part) {
    const wrap = document.createElement("span");
    wrap.className = MARK_CLASS;
    wrap.dataset.fireffectShipPart = part.id;
    wrap.title = `${part.name}: hover for a 3D view`;
    wrap.textContent = matchedText;

    wrap.addEventListener("pointerenter", () => {
      globalThis.FireffectShipViewer?.show(wrap, part);
    });
    wrap.addEventListener("pointerleave", () => {
      globalThis.FireffectShipViewer?.hide();
    });
    return wrap;
  }

  function processTextNode(textNode) {
    const finder = globalThis.FireffectShipParts;
    if (!finder) return;

    const text = textNode.nodeValue;
    if (!text) return;
    const matches = finder.findShipMatches(text);
    if (!matches.length) return;

    const parent = textNode.parentNode;
    if (!parent || shouldSkipElement(parent)) return;

    const frag = document.createDocumentFragment();
    let lastIndex = 0;
    for (const match of matches) {
      if (match.start > lastIndex) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex, match.start)));
      }
      frag.appendChild(createMark(match.word, match.part));
      lastIndex = match.end;
    }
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
    for (const child of children) walk(child);
  }

  function unwrapAll() {
    globalThis.FireffectShipViewer?.hideNow();
    for (const mark of document.querySelectorAll(`.${MARK_CLASS}`)) {
      const text = document.createTextNode(mark.textContent || "");
      mark.replaceWith(text);
      text.parentNode?.normalize();
    }
  }

  function scanDocument() {
    if (!enabled || !document.body || !globalThis.FireffectShipParts) return;
    walk(document.body);
  }

  function queueScan() {
    if (!enabled || scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      scanDocument();
    });
  }

  function startObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver((mutations) => {
      if (!enabled) return;
      for (const mutation of mutations) {
        if (mutation.type !== "childList" && mutation.type !== "characterData") continue;
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE && node.classList?.contains(MARK_CLASS)) continue;
          if (node.nodeType === Node.ELEMENT_NODE && node.id === "fireffect-ship-viewer-host") continue;
          queueScan();
          return;
        }
        if (mutation.type === "characterData") {
          queueScan();
          return;
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function stopObserver() {
    observer?.disconnect();
    observer = null;
  }

  async function reload() {
    let next;
    try {
      next = await browser.runtime.sendMessage({ type: "get-ship-part-config" });
    } catch {
      return;
    }
    const settings = globalThis.FireffectShipParts?.normalizeSettings(next?.settings);
    const nextEnabled = Boolean(settings?.enabled);
    if (!document.body) return;

    if (!nextEnabled) {
      enabled = false;
      stopObserver();
      unwrapAll();
      return;
    }

    if (enabled) {
      queueScan();
      return;
    }

    enabled = true;
    scanDocument();
    startObserver();
  }

  function init() {
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", init, { once: true });
      return;
    }
    reload();
  }

  browser.runtime.onMessage.addListener((message) => {
    if (message.type === "ship-parts-updated") reload();
  });

  globalThis.FireffectShipScanner = { reload, rescan: queueScan };
  init();
})();
