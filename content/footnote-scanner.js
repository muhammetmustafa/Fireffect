/**
 * Finds footnote references on the page and shows the matching note on hover.
 */
(() => {
  if (globalThis.FireffectFootnoteScanner) {
    globalThis.FireffectFootnoteScanner.reload();
    return;
  }

  const MARK_CLASS = "fireffect-fn";
  const HOST_ID = "fireffect-footnote-popup-host";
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
    "PRE",
  ]);

  let enabled = false;
  let scanQueued = false;
  let scanning = false;
  let observer = null;
  let notes = {};
  let host = null;
  let shadow = null;
  let card = null;
  let labelEl = null;
  let bodyEl = null;
  let hideTimer = 0;
  let activeAnchor = null;

  function shouldSkipElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.id === HOST_ID || el.id === "fireffect-ship-viewer-host") return true;
    if (el.classList?.contains(MARK_CLASS)) return true;
    if (el.isContentEditable) return true;
    if (el.closest?.(`.${MARK_CLASS}, #${HOST_ID}, #fireffect-ship-viewer-host`)) return true;
    return false;
  }

  function isBlock(el) {
    return el && BLOCK_TAGS.has(el.tagName);
  }

  function collectBlocks(root) {
    const blocks = [];
    const seen = new Set();

    function consider(el) {
      if (!el || seen.has(el) || shouldSkipElement(el)) return;
      const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text) return;
      seen.add(el);
      blocks.push(el);
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let node = root.nodeType === Node.ELEMENT_NODE ? root : null;
    if (node && isBlock(node) && node !== document.body) consider(node);

    while ((node = walker.nextNode())) {
      if (!isBlock(node) || shouldSkipElement(node)) continue;
      const nestedBlock = Array.from(node.children).some((child) => isBlock(child) && !shouldSkipElement(child));
      if (nestedBlock && node !== document.body) continue;
      consider(node);
    }
    return blocks;
  }

  function blockText(el) {
    return (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
  }

  function blockLines(el) {
    return (el.innerText || el.textContent || "")
      .split(/\n+/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(Boolean);
  }

  function isDefinitionOnlyBlock(el, finder) {
    const lines = blockLines(el);
    return lines.length > 0 && lines.every((line) => finder.parseDefinition(line));
  }

  function lineAround(text, index) {
    const start = Math.max(text.lastIndexOf("\n", index - 1), text.lastIndexOf("\r", index - 1)) + 1;
    let end = text.indexOf("\n", index);
    if (end === -1) end = text.length;
    return text.slice(start, end);
  }

  function textNodesIn(block) {
    const nodes = [];
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || shouldSkipElement(parent)) continue;
      if (parent.closest(`.${MARK_CLASS}`)) continue;
      nodes.push(node);
    }
    return nodes;
  }

  function offsetMap(block) {
    const nodes = textNodesIn(block);
    const pieces = [];
    let text = "";
    for (const node of nodes) {
      const value = node.nodeValue || "";
      pieces.push({ node, start: text.length, end: text.length + value.length });
      text += value;
    }
    return { text, pieces };
  }

  function locate(pieces, offset) {
    for (const piece of pieces) {
      if (offset >= piece.start && offset <= piece.end) {
        return { node: piece.node, offset: offset - piece.start };
      }
    }
    const last = pieces[pieces.length - 1];
    return last ? { node: last.node, offset: last.node.nodeValue.length } : null;
  }

  function wrapRange(block, start, end, id) {
    const { pieces } = offsetMap(block);
    const from = locate(pieces, start);
    const to = locate(pieces, end);
    if (!from || !to) return;

    const range = document.createRange();
    try {
      range.setStart(from.node, from.offset);
      range.setEnd(to.node, to.offset);
    } catch {
      return;
    }
    if (range.collapsed) return;

    const mark = createMark(id, range.toString());
    try {
      range.surroundContents(mark);
    } catch {
      // Split markup: wrap only when the match sits in a single text node.
      if (from.node === to.node && from.node.nodeType === Node.TEXT_NODE) {
        const node = from.node;
        const before = node.nodeValue.slice(0, from.offset);
        const mid = node.nodeValue.slice(from.offset, to.offset);
        const after = node.nodeValue.slice(to.offset);
        const parent = node.parentNode;
        if (!parent) return;
        if (before) parent.insertBefore(document.createTextNode(before), node);
        parent.insertBefore(createMark(id, mid), node);
        if (after) parent.insertBefore(document.createTextNode(after), node);
        parent.removeChild(node);
      }
    }
  }

  function createMark(id, label) {
    const wrap = document.createElement("span");
    wrap.className = MARK_CLASS;
    wrap.dataset.fireffectFn = id;
    wrap.tabIndex = 0;
    wrap.setAttribute("role", "button");
    wrap.setAttribute("aria-label", `Footnote ${id}`);
    wrap.textContent = label;
    wrap.addEventListener("pointerenter", () => showPopup(wrap, id));
    wrap.addEventListener("pointerleave", hidePopup);
    wrap.addEventListener("focus", () => showPopup(wrap, id));
    wrap.addEventListener("blur", hidePopup);
    return wrap;
  }

  function ensurePopup() {
    if (host?.isConnected) return;
    host = document.createElement("div");
    host.id = HOST_ID;
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        .card {
          position: fixed;
          z-index: 2147483646;
          max-width: min(22rem, calc(100vw - 16px));
          padding: 10px 12px 11px;
          border-radius: 12px;
          background: #1b1714;
          color: #f6efe8;
          font: 14px/1.45 "Segoe UI", "Trebuchet MS", sans-serif;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.38);
          pointer-events: none;
          opacity: 0;
          transform: translateY(4px);
          transition: opacity 0.12s ease, transform 0.12s ease;
        }
        .card.visible {
          opacity: 1;
          transform: none;
        }
        .label {
          margin: 0 0 4px;
          color: #e0b15a;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }
        .body {
          margin: 0;
          white-space: pre-wrap;
        }
      </style>
      <div class="card" role="tooltip">
        <p class="label"></p>
        <p class="body"></p>
      </div>
    `;
    card = shadow.querySelector(".card");
    labelEl = shadow.querySelector(".label");
    bodyEl = shadow.querySelector(".body");
    document.documentElement.appendChild(host);
  }

  function pageTextStyle(anchor) {
    const source = anchor.parentElement || anchor;
    return getComputedStyle(source);
  }

  function applyPageTypography(anchor) {
    const style = pageTextStyle(anchor);
    const fontSize = style.fontSize || "16px";
    bodyEl.style.fontFamily = style.fontFamily;
    bodyEl.style.fontSize = fontSize;
    bodyEl.style.fontWeight = style.fontWeight;
    bodyEl.style.fontStyle = style.fontStyle;
    bodyEl.style.fontVariant = style.fontVariant;
    bodyEl.style.lineHeight = style.lineHeight;
    bodyEl.style.letterSpacing = style.letterSpacing;
    bodyEl.style.wordSpacing = style.wordSpacing;
    bodyEl.style.textTransform = style.textTransform === "uppercase" ? "none" : style.textTransform;

    const sizePx = Number.parseFloat(fontSize) || 16;
    const maxWidth = Math.min(Math.max(sizePx * 28, 240), window.innerWidth - 16);
    card.style.maxWidth = `${Math.round(maxWidth)}px`;
    card.style.width = "max-content";
  }

  function place(anchor) {
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(card.offsetWidth || 352, window.innerWidth - 16);
    const height = card.offsetHeight || 72;
    let left = rect.left + rect.width / 2 - width / 2;
    let top = rect.bottom + 8;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    if (top + height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - height - 8);
    }
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
  }

  function showPopup(anchor, id) {
    const note = notes[id];
    if (!anchor || !note) return;
    clearTimeout(hideTimer);
    ensurePopup();
    activeAnchor = anchor;
    labelEl.textContent = `Footnote ${id}`;
    bodyEl.textContent = note.body;
    applyPageTypography(anchor);
    card.classList.add("visible");
    place(anchor);
  }

  function hidePopup() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      card?.classList.remove("visible");
      activeAnchor = null;
    }, 80);
  }

  function hidePopupNow() {
    clearTimeout(hideTimer);
    card?.classList.remove("visible");
    activeAnchor = null;
  }

  function markSuperscripts(block, definitionBlocks) {
    if (definitionBlocks.has(block)) return;
    for (const el of block.querySelectorAll("sup, a")) {
      if (shouldSkipElement(el) || el.closest(`.${MARK_CLASS}`)) continue;
      const raw = (el.textContent || "").trim();
      const bracket = raw.match(/^\[(\d{1,3})\]$/);
      const numeric = raw.match(/^(\d{1,3})$/);
      const id = bracket?.[1] || (el.tagName === "SUP" ? numeric?.[1] : null);
      if (!id || !notes[id]) continue;
      if (el.tagName === "A" && !bracket && el.closest("sup") == null) continue;
      const mark = createMark(id, el.textContent);
      el.replaceWith(mark);
    }
  }

  function unwrapAll() {
    hidePopupNow();
    for (const mark of document.querySelectorAll(`.${MARK_CLASS}`)) {
      const text = document.createTextNode(mark.textContent || "");
      mark.replaceWith(text);
      text.parentNode?.normalize();
    }
  }

  function scanDocument() {
    const finder = globalThis.FireffectFootnotes;
    if (!enabled || !document.body || !finder) return;

    scanning = true;
    try {
      unwrapAll();
      const blocks = collectBlocks(document.body);
      const lineTexts = [];
      const lineBlocks = [];
      for (const block of blocks) {
        for (const line of blockLines(block)) {
          lineTexts.push(line);
          lineBlocks.push(block);
        }
      }
      const analysis = finder.analyzePage(lineTexts.length ? lineTexts : blocks.map(blockText));
      notes = analysis.notes || {};
      const definitionBlocks = new Set(blocks.filter((block) => isDefinitionOnlyBlock(block, finder)));
      for (const index of analysis.definitionBlocks || []) {
        const block = lineBlocks[index];
        if (block) definitionBlocks.add(block);
      }

      if (!Object.keys(notes).length) return;

      blocks.forEach((block) => {
        if (definitionBlocks.has(block)) return;
        const { text } = offsetMap(block);
        const refs = finder.findReferences(text).filter((ref) => {
          if (!notes[ref.id]) return false;
          return !finder.parseDefinition(lineAround(text, ref.start));
        });
        for (let i = refs.length - 1; i >= 0; i--) {
          wrapRange(block, refs[i].start, refs[i].end, refs[i].id);
        }
        markSuperscripts(block, definitionBlocks);
      });
    } finally {
      scanning = false;
    }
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
      if (!enabled || scanning) return;
      for (const mutation of mutations) {
        if (mutation.type !== "childList" && mutation.type !== "characterData") continue;
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE && node.classList?.contains(MARK_CLASS)) continue;
          if (node.nodeType === Node.ELEMENT_NODE && node.id === HOST_ID) continue;
          queueScan();
          return;
        }
        if (mutation.type === "characterData") {
          const parent = mutation.target.parentElement;
          if (parent?.closest?.(`.${MARK_CLASS}, #${HOST_ID}`)) continue;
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
      next = await browser.runtime.sendMessage({ type: "get-footnote-config" });
    } catch {
      return;
    }
    const settings = globalThis.FireffectFootnotes?.normalizeSettings(next?.settings);
    const nextEnabled = Boolean(settings?.enabled);
    if (!document.body) return;

    if (!nextEnabled) {
      enabled = false;
      stopObserver();
      unwrapAll();
      notes = {};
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
    if (message.type === "footnotes-updated") reload();
  });

  window.addEventListener(
    "scroll",
    () => {
      if (activeAnchor) hidePopupNow();
    },
    true
  );
  window.addEventListener("resize", hidePopupNow);

  globalThis.FireffectFootnoteScanner = { reload, rescan: queueScan };
  init();
})();
