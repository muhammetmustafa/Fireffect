/**
 * Finds prices on the page and adds the converted amount next to them.
 *
 * Text is read per block as one string, so prices split across elements
 * (<span>$</span><span>19</span><sup>99</sup>) are recognized too. Page text is never
 * rewritten: badges are inserted between nodes, splitting a text node only when needed.
 */
(() => {
  if (globalThis.FireffectMoneyScanner) {
    globalThis.FireffectMoneyScanner.reload();
    return;
  }

  const BADGE_CLASS = "fireffect-money";
  const SCAN_DELAY_MS = 150;
  const BREAK = "\ue000"; // Never matches anything in the parser.

  const SKIP_TAGS = new Set(
    "SCRIPT STYLE NOSCRIPT TEMPLATE TEXTAREA INPUT SELECT OPTION CODE PRE KBD SAMP SVG MATH HEAD TITLE IFRAME OBJECT CANVAS VIDEO AUDIO".split(" ")
  );
  const INLINE_TAGS = new Set(
    "A ABBR B BDI BDO BIG CITE DATA DEL DFN EM FONT I INS LABEL MARK NOBR Q S SMALL SPAN STRIKE STRONG SUB SUP TIME TT U VAR WBR".split(" ")
  );
  const CENTS_HINT = /cent|fraction|decimal|minor|penn/i;

  // Domains that are country codes on paper but used worldwide.
  const GENERIC_TLDS = new Set("ai app cc co dev fm gg io ly me sh so to tv ws".split(" "));
  const LANG_REGION = {
    ja: "JP", zh: "CN", ko: "KR", sv: "SE", nb: "NO", nn: "NO", no: "NO", da: "DK", is: "IS", hu: "HU",
    fa: "IR", tr: "TR", ru: "RU", pl: "PL", cs: "CZ", uk: "UA", sr: "RS", hi: "IN",
  };

  const { convert, formatMoney } = globalThis.FireffectCurrencies;
  const { parse, mayContainMoney } = globalThis.FireffectMoneyParser;

  let config = null; // { settings, rates, date }
  let context = {};
  let observer = null;
  let scanTimer = null;
  const dirty = new Map(); // element → scan its nested blocks too?
  const splits = new Map(); // original text node → text nodes we split off it, in order

  // --- Page hints for ambiguous symbols ---

  function readContext() {
    const [lang = "", ...subtags] = (document.documentElement.lang || "").split(/[-_]/);
    const language = lang.toLowerCase();
    const tld = location.hostname.split(".").pop().toLowerCase();
    const langRegion = subtags.find((part) => /^[a-z]{2}$/i.test(part));

    const regions = [];
    if (/^[a-z]{2}$/.test(tld) && !GENERIC_TLDS.has(tld)) regions.push(tld.toUpperCase());
    if (langRegion) regions.push(langRegion.toUpperCase());
    if (LANG_REGION[language]) regions.push(LANG_REGION[language]);

    const declared = document.querySelector(
      'meta[property="product:price:currency"], meta[property="og:price:currency"], [itemprop="priceCurrency"]'
    );
    const pageCurrency = (declared?.getAttribute("content") || declared?.textContent || "")
      .trim()
      .toUpperCase();

    return { regions, lang: language, pageCurrency };
  }

  // --- Reading text ---

  const isBadge = (node) =>
    node.nodeType === Node.ELEMENT_NODE && node.classList.contains(BADGE_CLASS);
  const isInline = (el) => INLINE_TAGS.has(el.tagName.toUpperCase());
  const isSkipped = (el) => SKIP_TAGS.has(el.tagName.toUpperCase()) || el.isContentEditable;

  function blockOf(node) {
    let el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    while (el && el !== document.body && isInline(el)) el = el.parentElement;
    return el;
  }

  /** What to put between text from two different elements that touch without whitespace. */
  function joint(previous, node) {
    const next = node.nodeValue;
    if (!/\d$/.test(previous)) return "";
    if (/^\s*[$€£¥]\s*\d/.test(next)) return BREAK; // "Qty 5" + "€10"
    if (!/^\d/.test(next)) return "";
    const parent = node.parentElement;
    const isCents =
      /^\d{2}\s*$/.test(next) &&
      (parent.closest("sup") || CENTS_HINT.test(parent.getAttribute("class") || ""));
    return isCents ? "." : BREAK;
  }

  /**
   * Split a block into runs of adjacent inline text.
   * run = { text, pieces: [{ node, start, end }], badges: [{ el, at }] }
   */
  function collectRuns(root, deep) {
    const runs = [];
    const before = config.settings.position === "before";
    let run;
    const startRun = () => {
      run = { text: "", pieces: [], badges: [] };
      runs.push(run);
    };

    function addText(node) {
      if (!node.nodeValue) return;
      const last = run.pieces[run.pieces.length - 1];
      if (last && last.node.parentNode !== node.parentNode) run.text += joint(run.text, node);
      const start = run.text.length;
      if (before) {
        // A badge placed before an amount belongs to the text that follows it.
        for (const badge of run.badges) badge.at ??= start;
      }
      run.text += node.nodeValue;
      run.pieces.push({ node, start, end: run.text.length });
    }

    function visit(parent, isRoot) {
      for (let child = parent.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === Node.TEXT_NODE) {
          addText(child);
        } else if (child.nodeType !== Node.ELEMENT_NODE) {
          continue;
        } else if (isBadge(child)) {
          run.badges.push({ el: child, at: before ? null : run.text.length });
        } else if (!isSkipped(child) && isInline(child)) {
          visit(child, false);
        } else {
          startRun();
          if (!isSkipped(child) && (deep || !isRoot)) {
            visit(child, false);
            startRun();
          }
        }
      }
    }

    startRun();
    visit(root, true);
    return runs;
  }

  // --- Writing badges ---

  function describe(match) {
    const { settings, rates, date } = config;
    if (match.code === settings.target) return null;
    const converted = match.values.map((v) => convert(v, match.code, settings.target, rates));
    if (converted.some((v) => v === null)) return null;

    const show = (values, code, options) =>
      values.map((v) => formatMoney(v, code, options)).join(" – ");
    const full = { compact: false };
    return {
      text: `≈ ${show(converted, settings.target)}`,
      title:
        `${show(match.values, match.code, full)} (${match.code}) ≈ ` +
        `${show(converted, settings.target, full)} (${settings.target})` +
        (date ? ` · rates from ${date}` : ""),
    };
  }

  function createBadge({ text, title }) {
    const badge = document.createElement("span");
    badge.className = `${BADGE_CLASS} ${BADGE_CLASS}-${config.settings.position}`;
    // A real space, not just a margin, so copied text does not run into the price.
    badge.textContent = config.settings.position === "before" ? `${text} ` : ` ${text}`;
    badge.title = title;
    badge.translate = false;
    return badge;
  }

  function splitAt(node, offset) {
    const tail = node.splitText(offset);
    const owner = [...splits].find(([, tails]) => tails.includes(node));
    if (owner) {
      owner[1].splice(owner[1].indexOf(node) + 1, 0, tail);
    } else {
      splits.set(node, [tail, ...(splits.get(node) || [])]);
    }
    return tail;
  }

  function insertBadge(run, match, badge) {
    const first = run.pieces.find((p) => match.start >= p.start && match.start < p.end);
    const last = run.pieces.find((p) => match.end > p.start && match.end <= p.end);
    if (!first || !last) return;

    const before = config.settings.position === "before";
    const piece = before ? first : last;
    const offset = (before ? match.start : match.end) - piece.start;
    let node = piece.node;

    if (offset > 0 && offset < node.nodeValue.length) {
      node.parentNode.insertBefore(badge, splitAt(node, offset));
      return;
    }

    // For split prices, step out of the "$" or superscript-cents element.
    const common = commonAncestor(first.node, last.node);
    const edge = before ? "previousSibling" : "nextSibling";
    while (node.parentNode !== common && !node[edge]) node = node.parentNode;
    node.parentNode.insertBefore(badge, before ? node : node.nextSibling);
  }

  function commonAncestor(a, b) {
    let el = a.parentNode;
    while (!el.contains(b)) el = el.parentNode;
    return el;
  }

  function annotateRun(run) {
    const wanted = new Map();
    if (mayContainMoney(run.text)) {
      for (const match of parse(run.text, context)) {
        const label = describe(match);
        if (label) {
          wanted.set(config.settings.position === "before" ? match.start : match.end, { match, label });
        }
      }
    }

    // Keep badges that are still right so repeated scans do not touch the page.
    for (const { el, at } of run.badges) {
      const want = wanted.get(at);
      if (want && el.title === want.label.title) wanted.delete(at);
      else el.remove();
    }

    // Last to first, so earlier offsets stay valid when a text node is split.
    for (const { match, label } of [...wanted.values()].reverse()) {
      insertBadge(run, match, createBadge(label));
    }
  }

  function scan(root, deep) {
    if (!root?.isConnected || isSkipped(root)) return;
    for (const run of collectRuns(root, deep)) {
      if (run.pieces.length || run.badges.length) annotateRun(run);
    }
  }

  /** Undo everything, rejoining text nodes that were split. */
  function clearAll() {
    for (const badge of document.querySelectorAll(`.${BADGE_CLASS}`)) badge.remove();
    for (const [head, tails] of splits) {
      for (const tail of tails) {
        if (!head.isConnected || head.nextSibling !== tail) break;
        head.nodeValue += tail.nodeValue;
        tail.remove();
      }
    }
    splits.clear();
  }

  // --- Watching the page ---

  function markDirty(el, deep) {
    if (el) dirty.set(el, deep || dirty.get(el) || false);
  }

  function handleMutations(mutations) {
    for (const { type, target, addedNodes, removedNodes } of mutations) {
      if (type === "characterData") {
        // The page rewrote a text node we had split: the pieces we cut off are now stale.
        for (const tail of splits.get(target) || []) tail.remove();
        splits.delete(target);
        markDirty(blockOf(target), false);
        continue;
      }
      for (const node of addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE && !isInline(node)) markDirty(node, true);
        else markDirty(blockOf(target), false);
      }
      for (const node of removedNodes) {
        if (node.nodeType === Node.TEXT_NODE || (node.nodeType === Node.ELEMENT_NODE && isInline(node))) {
          markDirty(blockOf(target), false);
        }
      }
    }
    if (dirty.size && !scanTimer) scanTimer = setTimeout(flush, SCAN_DELAY_MS);
  }

  function flush() {
    scanTimer = null;
    if (!observer) return;
    handleMutations(observer.takeRecords());
    clearTimeout(scanTimer);
    scanTimer = null;

    for (const head of splits.keys()) if (!head.isConnected) splits.delete(head);
    const work = [...dirty];
    dirty.clear();
    for (const [el, deep] of work) {
      if (el.parentElement?.closest(`.${BADGE_CLASS}`) || isBadge(el)) continue;
      scan(el, deep);
    }
    observer.takeRecords(); // Ignore our own changes.
  }

  function stop() {
    observer?.disconnect();
    observer = null;
    clearTimeout(scanTimer);
    scanTimer = null;
    dirty.clear();
  }

  function start() {
    context = readContext();
    observer = new MutationObserver(handleMutations);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    markDirty(document.body, true);
    flush();
  }

  async function reload() {
    let next;
    try {
      next = await browser.runtime.sendMessage({ type: "get-currency-config" });
    } catch {
      return; // Extension was reloaded or disabled.
    }
    if (!next || !document.body) return;
    if (config && observer && JSON.stringify(next) === JSON.stringify(config)) return;
    stop();
    clearAll();
    config = next;
    if (config.settings.enabled && config.rates) start();
  }

  browser.runtime.onMessage.addListener((message) => {
    if (message.type === "currency-updated") reload();
  });

  globalThis.FireffectMoneyScanner = { reload };
  reload();
})();
