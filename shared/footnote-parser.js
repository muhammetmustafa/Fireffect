/**
 * Offline footnote matching for novel pages and similar articles.
 * Page text is never sent anywhere.
 *
 * parseDefinition(text) → { id, body, style, hasBacklink } | null
 * findReferences(text) → [{ start, end, id, raw, style }]
 * analyzePage(blockTexts) → { notes, definitionBlocks }
 * cleanNoteBody(text) → string
 * normalizeSettings(raw) → { enabled }
 */
(() => {
  if (globalThis.FireffectFootnotes) return;

  const BACKLINK = /[☜↩↵↑⇧↺]/;
  const BACKLINK_TAIL = /[\s]*[☜↩↵↑⇧↺]+[\s]*$/;
  const SUPER_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  const SUPER_MAP = {
    "⁰": "0",
    "¹": "1",
    "²": "2",
    "³": "3",
    "⁴": "4",
    "⁵": "5",
    "⁶": "6",
    "⁷": "7",
    "⁸": "8",
    "⁹": "9",
  };

  const DEFINITION_PATTERNS = [
    { style: "bracket", re: /^\s*\[(\d{1,3})\]\s*[:.\-–—]?\s+(\S[\s\S]*)$/ },
    { style: "cjk", re: /^\s*【(\d{1,3})】\s*[:：.\-–—]?\s*(\S[\s\S]*)$/ },
    { style: "mark", re: /^\s*※\s*(\d{1,3})\s*[:：.\-–—]?\s*(\S[\s\S]*)$/ },
    { style: "note", re: /^\s*(?:注|註|note|footnote|tl(?:n)?|t\/n)\s*(\d{1,3})\s*[:：.\-–—]\s*(\S[\s\S]*)$/i },
    { style: "numbered", re: /^\s*(\d{1,3})\s*[.)]\s+(\S[\s\S]*)$/ },
    { style: "super", re: new RegExp(`^\\s*([${SUPER_DIGITS}]+)\\s+(\\S[\\s\\S]*)$`) },
  ];

  const REFERENCE_PATTERNS = [
    { style: "bracket", re: /\[(\d{1,3})\]/g },
    { style: "cjk", re: /【(\d{1,3})】/g },
    { style: "paren", re: /\((\d{1,3})\)/g },
    { style: "super", re: new RegExp(`[${SUPER_DIGITS}]+`, "g") },
  ];

  function superscriptToId(raw) {
    let id = "";
    for (const ch of raw) {
      if (!SUPER_MAP[ch]) return null;
      id += SUPER_MAP[ch];
    }
    return id.replace(/^0+(?=\d)/, "") || "0";
  }

  function normalizeId(raw) {
    const id = String(raw || "").replace(/^0+(?=\d)/, "");
    return id || null;
  }

  function cleanNoteBody(text) {
    return String(text || "")
      .replace(BACKLINK_TAIL, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function looksLikeQuote(text) {
    return /^["“«「『]/.test(String(text || "").trim());
  }

  function continuationLookahead(texts, startIndex) {
    let sawQuote = false;
    for (let j = startIndex + 1; j < texts.length && j <= startIndex + 8; j++) {
      const text = String(texts[j] || "").trim();
      if (!text) continue;
      if (parseDefinition(text)) return { foundBacklink: false, sawQuote };
      if (looksLikeQuote(text)) sawQuote = true;
      if (BACKLINK.test(text)) return { foundBacklink: true, sawQuote };
    }
    return { foundBacklink: false, sawQuote };
  }

  function shouldTakeContinuation(text, lookahead) {
    const trimmed = String(text || "").trim();
    if (!trimmed || parseDefinition(trimmed)) return false;
    if (BACKLINK.test(trimmed) || looksLikeQuote(trimmed)) return true;
    if (findReferences(trimmed).length) return false;
    return lookahead.foundBacklink;
  }

  function attachContinuations(texts, def) {
    const startIndex = def.blockIndex;
    if (def.hasBacklink) {
      return { ...def, extraIndexes: [] };
    }

    const lookahead = continuationLookahead(texts, startIndex);
    if (!lookahead.foundBacklink && !lookahead.sawQuote) {
      return { ...def, extraIndexes: [] };
    }

    const parts = [def.body];
    const extraIndexes = [];
    let hasBacklink = false;

    for (let j = startIndex + 1; j < texts.length; j++) {
      const raw = String(texts[j] || "");
      if (!raw.trim()) continue;
      if (!shouldTakeContinuation(raw, lookahead)) break;
      extraIndexes.push(j);
      const piece = cleanNoteBody(raw);
      if (piece) parts.push(piece);
      if (BACKLINK.test(raw)) {
        hasBacklink = true;
        break;
      }
      if (extraIndexes.length >= 8) break;
    }

    if (!extraIndexes.length) return { ...def, extraIndexes: [] };
    return {
      ...def,
      body: parts.filter(Boolean).join("\n"),
      hasBacklink: def.hasBacklink || hasBacklink,
      extraIndexes,
    };
  }

  function parseDefinition(text) {
    const source = String(text || "");
    if (!source.trim()) return null;

    for (const { style, re } of DEFINITION_PATTERNS) {
      const match = source.match(re);
      if (!match) continue;
      const id = style === "super" ? superscriptToId(match[1]) : normalizeId(match[1]);
      const body = cleanNoteBody(match[2]);
      if (!id || !body) return null;
      return {
        id,
        body,
        style,
        hasBacklink: BACKLINK.test(source),
      };
    }
    return null;
  }

  function isWordChar(ch) {
    return Boolean(ch) && /[A-Za-z0-9_)\]]/.test(ch);
  }

  function findReferences(text) {
    const source = String(text || "");
    const matches = [];

    for (const { style, re } of REFERENCE_PATTERNS) {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(source))) {
        const raw = match[0];
        const start = match.index;
        const end = start + raw.length;
        const id = style === "super" ? superscriptToId(raw) : normalizeId(match[1]);
        if (!id) continue;

        if (style === "bracket" || style === "cjk") {
          if (isWordChar(source[start - 1])) continue;
        }

        if (style === "paren") {
          const before = source.slice(0, start).trim();
          if (!before) continue;
          if (isWordChar(source[start - 1])) continue;
        }

        if (style === "super") {
          if (!source.slice(0, start).trim()) continue;
        }

        matches.push({ start, end, id, raw, style });
      }
    }

    matches.sort((a, b) => a.start - b.start || b.end - a.end);
    const kept = [];
    let cursor = 0;
    for (const match of matches) {
      if (match.start < cursor) continue;
      kept.push(match);
      cursor = match.end;
    }
    return kept;
  }

  function lastContentIndexes(blockTexts, count) {
    const indexes = [];
    for (let i = blockTexts.length - 1; i >= 0 && indexes.length < count; i--) {
      if (String(blockTexts[i] || "").trim()) indexes.push(i);
    }
    return indexes;
  }

  function trailingNumberedRun(defs, blockTexts) {
    const trailing = new Set(lastContentIndexes(blockTexts, 12));
    const run = defs
      .filter((def) => def.style === "numbered" && trailing.has(def.blockIndex))
      .sort((a, b) => a.blockIndex - b.blockIndex);
    if (!run.length) return new Set();

    const ids = run.map((def) => Number(def.id));
    const consecutive = ids.every((id, i) => i === 0 || id === ids[i - 1] + 1);
    if (!consecutive) return new Set();
    if (ids[0] !== 1 && run.length === 1) return new Set([run[0].blockIndex]);
    if (ids[0] === 1) return new Set(run.map((def) => def.blockIndex));
    return new Set();
  }

  function definitionScore(def) {
    let score = def.blockIndex * 10;
    if (def.style !== "numbered") score += 2;
    if (def.hasBacklink) score += 1;
    return score;
  }

  function shouldAcceptDefinition(def, firstRefIndex, trailingBlocks) {
    if (def.style !== "numbered") return true;
    if (trailingBlocks.has(def.blockIndex)) return true;
    const first = firstRefIndex[def.id];
    return first != null && def.blockIndex > first;
  }

  /**
   * @param {string[]} blockTexts
   * @returns {{ notes: Record<string, { id: string, body: string, blockIndex: number, style: string }>, definitionBlocks: number[] }}
   */
  function analyzePage(blockTexts) {
    const texts = Array.isArray(blockTexts) ? blockTexts : [];
    const candidateDefs = [];
    const rawRefs = [];

    for (let i = 0; i < texts.length; i++) {
      const text = texts[i];
      const def = parseDefinition(text);
      if (def) {
        candidateDefs.push({ ...def, blockIndex: i });
        continue;
      }
      for (const ref of findReferences(text)) {
        rawRefs.push({ ...ref, blockIndex: i });
      }
    }

    const firstRefIndex = {};
    for (const ref of rawRefs) {
      if (firstRefIndex[ref.id] == null) firstRefIndex[ref.id] = ref.blockIndex;
    }

    const trailingBlocks = trailingNumberedRun(candidateDefs, texts);
    const lastBlocks = new Set(lastContentIndexes(texts, 16));
    for (const def of candidateDefs) {
      if (def.style !== "numbered" || !lastBlocks.has(def.blockIndex)) continue;
      if (firstRefIndex[def.id] != null || def.hasBacklink) trailingBlocks.add(def.blockIndex);
    }

    const notes = {};
    const definitionBlocks = new Set();
    for (const def of candidateDefs) {
      if (!shouldAcceptDefinition(def, firstRefIndex, trailingBlocks)) continue;
      const expanded = attachContinuations(texts, def);
      const prev = notes[def.id];
      if (!prev || definitionScore(expanded) >= definitionScore(prev)) {
        notes[def.id] = {
          id: expanded.id,
          body: expanded.body,
          blockIndex: expanded.blockIndex,
          style: expanded.style,
        };
        definitionBlocks.add(expanded.blockIndex);
        for (const index of expanded.extraIndexes) definitionBlocks.add(index);
      }
    }

    // Keep accepted notes even without a plain-text [1] marker so the scanner
    // can still pair them with superscript references.
    return {
      notes,
      definitionBlocks: [...definitionBlocks],
    };
  }

  function normalizeSettings(raw) {
    return {
      enabled: raw?.enabled !== false,
    };
  }

  globalThis.FireffectFootnotes = {
    parseDefinition,
    findReferences,
    analyzePage,
    cleanNoteBody,
    normalizeSettings,
  };
})();
