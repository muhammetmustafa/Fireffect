/**
 * Finds monetary amounts in plain text. No DOM access, so it can be unit tested.
 *
 * parse(text, context) → [{ start, end, code, values: [n] | [low, high] }]
 *   context.regions      country hints, strongest first (["CA"])
 *   context.lang         page language ("en", "de")
 *   context.pageCurrency currency the page declares for itself ("CAD")
 */
(() => {
  if (globalThis.FireffectMoneyParser) return;

  const { MARKERS, ALL_CODES, DOT_THOUSANDS, THREE_DECIMALS, resolveCode, codeRefines } =
    globalThis.FireffectCurrencies;

  // --- Normalization (always one char in, one char out, so offsets stay valid) ---

  const DIGIT_ZEROS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0e50, 0xff10];
  const CHAR_MAP = {
    "\u00a0": " ", "\u202f": " ", "\u2009": " ", "\u2007": " ", "\u3000": " ",
    "\u2019": "'", "\u2018": "'", "\u02bc": "'",
    "\u066c": ",", "\u060c": ",", "\uff0c": ",", "\u066b": ".", "\uff0e": ".",
    "\u2212": "-", "\uff0d": "-",
    "\uff04": "$", "\uffe5": "¥", "\uffe1": "£", "\uffe0": "¢", "\uffe6": "₩",
  };
  const NORMALIZE_RE =
    /[\u00a0\u202f\u2009\u2007\u3000\u2018\u2019\u02bc\u066b\u066c\u060c\u2212\uff04\uff0c-\uff0e\uffe0\uffe1\uffe5\uffe6\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef\u0e50-\u0e59\uff10-\uff19]/g;

  function normalize(text) {
    return text.replace(NORMALIZE_RE, (ch) => {
      if (CHAR_MAP[ch]) return CHAR_MAP[ch];
      const code = ch.charCodeAt(0);
      const zero = DIGIT_ZEROS.find((z) => code >= z && code <= z + 9);
      return zero === undefined ? ch : String(code - zero);
    });
  }

  // --- Magnitudes ---

  const MAGNITUDES = new Map();
  const addMagnitudes = (value, words) => {
    for (const word of words.split("|")) MAGNITUDES.set(word, value);
  };
  addMagnitudes(1e2, "hundred");
  addMagnitudes(1e3, "k|thousand|thousands|grand|tsd|tausend|mille|тыс|тысяч|тысячи|тисяч|هزار|ألف|الف|हज़ार|हजार|nghìn|ngàn|ribu|rb|พัน");
  addMagnitudes(1e5, "lakh|lakhs|lac|lacs|लाख");
  addMagnitudes(1e6, "m|mm|mn|mln|mio|million|millions|millionen|millones|millón|millon|milhões|milhão|milioni|milione|milionów|miljoen|miljoner|milyon|млн|миллион|миллиона|миллионов|мільйонів|میلیون|مليون|triệu|juta|jt|ล้าน");
  addMagnitudes(1e7, "crore|crores|cr|करोड़|करोड");
  addMagnitudes(1e9, "b|bn|bln|billion|billions|md|mrd|mld|mlrd|milliard|milliards|milliarde|milliarden|miliardi|miliardów|miljard|milyar|млрд|миллиард|миллиарда|миллиардов|мільярдів|میلیارد|مليار|tỷ|miliar");
  addMagnitudes(1e12, "t|tn|trn|trillion|trillions|трлн|تریلیون|triliun");

  // CJK units attach directly and can chain: 1億2000万円
  const CJK_UNITS = {
    百万: 1e6, 百萬: 1e6, 千万: 1e7, 千萬: 1e7, 百: 1e2, 千: 1e3, 仟: 1e3, 万: 1e4, 萬: 1e4,
    亿: 1e8, 億: 1e8, 兆: 1e12, 천만: 1e7, 백만: 1e6, 천: 1e3, 만: 1e4, 억: 1e8, 조: 1e12,
  };

  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const byLength = (a, b) => b.length - a.length;
  const LETTER = "\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Arabic}\\p{Script=Hebrew}";
  const LETTER_RE = new RegExp(`[${LETTER}]`, "u");

  const magnitudeWords = [...MAGNITUDES.keys()].filter((w) => w.length > 1).sort(byLength);
  // Single letters must touch the number ("$20 M" is a shirt size) unless a symbol follows ("5 M€").
  const MAGNITUDE_RE = new RegExp(
    `(?:\\s{0,3}(${magnitudeWords.map(escapeRe).join("|")})|([kmbt])|\\s([kmb])(?=[$€£¥]))(?![${LETTER}\\d]|-[${LETTER}])`,
    "iuy"
  );
  const CJK_UNIT_RE = new RegExp(`\\s?(${Object.keys(CJK_UNITS).sort(byLength).join("|")})`, "y");

  // --- Numbers ---

  const NUMBER =
    "(?:\\d{1,2}(?:,\\d{2})+,\\d{3}(?:\\.\\d+)?" + // 12,34,567.00
    "|\\d{1,3}([ .,'_])\\d{3}(?:\\1\\d{3})*(?:(?!\\1)[.,]\\d+)?" + // 1,234.5  1.234,5  1 234,5  1'234.5
    "|\\d+(?:[.,]\\d+)?" + // 1234.5
    "|\\.\\d+)(?!\\d)"; // .99
  const NUMBER_RE = new RegExp(NUMBER, "g");
  const NUMBER_AT_RE = new RegExp(NUMBER, "y");
  const DASH_CENTS_RE = /[.,][-–—]{1,2}(?!\d)/y; // 100,-  5.–

  const SMALL_WORDS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
    twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
    nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  };
  const SCALE_WORDS = { hundred: 1e2, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
  const SCALES = Object.keys(SCALE_WORDS).join("|");
  const NUMBER_WORD = `(?:${Object.keys(SMALL_WORDS).sort(byLength).join("|")}|${SCALES})`;
  const WORD_NUMBER_RE = new RegExp(
    `(?<![\\p{L}\\d-])(?:half\\s+an?\\s+(?:${SCALES})|(?:an?\\s+(?=${SCALES}))?${NUMBER_WORD}(?:(?:\\s+and\\s+|[\\s-]+)${NUMBER_WORD})*)(?!\\p{L})`,
    "giu"
  );

  function wordsToNumber(phrase) {
    let total = 0;
    let current = 0;
    let half = false;
    for (const word of phrase.toLowerCase().split(/[\s-]+/)) {
      if (word === "half") half = true;
      else if (SMALL_WORDS[word]) current += SMALL_WORDS[word];
      else if (word === "hundred") current = (current || 1) * 100;
      else if (SCALE_WORDS[word]) {
        total += (current || 1) * SCALE_WORDS[word];
        current = 0;
      }
    }
    return (total + current) * (half ? 0.5 : 1);
  }

  const DOT_DECIMAL_LANGS = new Set(["en", "zh", "ja", "ko", "he", "hi", "th", "bn", "ur"]);

  /** Decide which separator is the decimal point; "1.299" depends on currency and language. */
  function numberValue(raw, code, context) {
    const compact = raw.replace(/[ '_]/g, "");
    const lastDot = compact.lastIndexOf(".");
    const lastComma = compact.lastIndexOf(",");

    let decimalAt = -1;
    if (lastDot >= 0 && lastComma >= 0) {
      decimalAt = Math.max(lastDot, lastComma);
      // 12,34,567 style and 1.000.000,5 both end up with the last separator as decimal.
    } else if (lastDot >= 0 || lastComma >= 0) {
      const sep = lastDot >= 0 ? "." : ",";
      const at = Math.max(lastDot, lastComma);
      const single = compact.indexOf(sep) === at;
      const threeDigits = compact.length - at - 1 === 3;
      if (single && (!threeDigits || isThreeDigitDecimal(compact, sep, code, context))) decimalAt = at;
    }

    if (decimalAt < 0) return Number(compact.replace(/[.,]/g, ""));
    return Number(
      `${compact.slice(0, decimalAt).replace(/[.,]/g, "") || "0"}.${compact.slice(decimalAt + 1)}`
    );
  }

  function isThreeDigitDecimal(compact, sep, code, context) {
    if (/^0?[.,]/.test(compact)) return true;
    if (sep === ",") return false;
    if (THREE_DECIMALS.has(code)) return true;
    if (compact.endsWith("000") || DOT_THOUSANDS.has(code)) return false;
    return !context.lang || DOT_DECIMAL_LANGS.has(context.lang);
  }

  function readQuantity(s, match, original, context) {
    let raw = match[0];
    const start = match.index;

    // "iPhone 15 999 USD" in English is not 15,999; "10 000 USD" and no-break spaces are.
    if (match[1] === " " && context.lang === "en" && !raw.endsWith("000")) {
      const gap = raw.indexOf(" ");
      if (original[start + gap] === " ") raw = raw.slice(0, gap);
    }

    const q = { start, end: start + raw.length, raw, mag: 1, extra: 0 };

    CJK_UNIT_RE.lastIndex = q.end;
    let unit = CJK_UNIT_RE.exec(s);
    if (unit) {
      q.mag = CJK_UNITS[unit[1]];
      q.end = CJK_UNIT_RE.lastIndex;
      while (unit) {
        NUMBER_AT_RE.lastIndex = q.end;
        const more = NUMBER_AT_RE.exec(s);
        if (!more) break;
        const amount = numberValue(more[0], "JPY", context);
        CJK_UNIT_RE.lastIndex = NUMBER_AT_RE.lastIndex;
        unit = CJK_UNIT_RE.exec(s);
        q.extra += amount * (unit ? CJK_UNITS[unit[1]] : 1);
        q.end = unit ? CJK_UNIT_RE.lastIndex : NUMBER_AT_RE.lastIndex;
      }
      return q;
    }

    MAGNITUDE_RE.lastIndex = q.end;
    const mag = MAGNITUDE_RE.exec(s);
    if (mag) {
      q.mag = MAGNITUDES.get((mag[1] || mag[2] || mag[3]).toLowerCase());
      q.end = MAGNITUDE_RE.lastIndex;
      if (s[q.end] === ".") {
        SUFFIX_RE.lastIndex = q.end + 1; // "2,5 Mio. €", but not the end of a sentence
        if (SUFFIX_RE.test(s)) q.end += 1;
      }
      return q;
    }

    // "5 mil pesos" is thousands, "$5 mil" in English is millions; "bin" is only Turkish.
    const local = /^\s?(mil|bin)(?!\p{L})/iu.exec(s.slice(q.end, q.end + 6));
    if (local && (local[1].toLowerCase() === "mil" || context.lang === "tr")) {
      q.mag = local[1].toLowerCase() === "mil" && context.lang === "en" ? 1e6 : 1e3;
      q.end += local[0].length;
      return q;
    }

    DASH_CENTS_RE.lastIndex = q.end;
    if (DASH_CENTS_RE.test(s)) q.end = DASH_CENTS_RE.lastIndex;
    return q;
  }

  function readQuantities(s, original, context) {
    const list = [];
    NUMBER_RE.lastIndex = 0;
    let match;
    while ((match = NUMBER_RE.exec(s))) {
      const q = readQuantity(s, match, original, context);
      list.push(q);
      NUMBER_RE.lastIndex = q.end;
    }
    for (const words of s.matchAll(WORD_NUMBER_RE)) {
      const start = words.index;
      const end = start + words[0].length;
      if (list.some((q) => q.start < end && start < q.end)) continue;
      list.push({ start, end, raw: null, words: wordsToNumber(words[0]), mag: 1, extra: 0 });
    }
    return list.sort((a, b) => a.start - b.start);
  }

  function quantityValue(q, code, context) {
    if (q.words) return q.words;
    return numberValue(q.raw, code, context) * q.mag + q.extra;
  }

  // --- Currency markers ---

  const exact = new Map(); // text as written → markers
  const folded = new Map(); // lowercase → case-insensitive markers
  const prefixForms = new Set();
  const suffixForms = new Set();

  const push = (map, key, marker) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(marker);
  };

  for (const marker of MARKERS) {
    const at = marker.at || "both";
    for (const form of marker.v.split("|")) {
      push(exact, form, marker);
      if (!marker.cs) push(folded, form.toLowerCase(), marker);
      if (at !== "suffix") prefixForms.add(form);
      if (at !== "prefix") suffixForms.add(form);
    }
  }

  const formSource = (form) => escapeRe(form).replace(/ /g, "\\s+");
  const alternation = (forms, wrap) => [...forms].sort(byLength).map(wrap).join("|");

  const PREFIX_RE = new RegExp(
    `(${alternation(prefixForms, (f) =>
      LETTER_RE.test(f[0]) ? `(?<![${LETTER}\\d_])${formSource(f)}` : formSource(f)
    )})(\\s*\\)?\\s*[:=]?\\s*)(-?)$`,
    "iu"
  );
  const SUFFIX_RE = new RegExp(
    `(\\s{0,30})(-?)(${alternation(suffixForms, (f) =>
      LETTER_RE.test(f[f.length - 1]) ? `${formSource(f)}(?![${LETTER}\\d_])` : formSource(f)
    )})`,
    "iuy"
  );
  const CODE_AFTER_RE = new RegExp(
    `\\s?(?:\\((${ALL_CODES.join("|")})\\)|(${ALL_CODES.join("|")}))(?![\\p{L}\\d])`,
    "uy"
  );
  const CODE_BEFORE_RE = new RegExp(`(?<![\\p{L}\\d])(${ALL_CODES.join("|")})\\s?$`, "u");

  const PREFIX_WINDOW = 48;

  function lookupMarker(text, side, context) {
    const form = text.replace(/\s+/g, " ");
    const candidates = exact.get(form) || folded.get(form.toLowerCase()) || [];
    return candidates.find(
      (m) =>
        (!m.at || m.at === "both" || m.at === side) &&
        (!m.regions || m.regions.some((r) => context.regions?.includes(r)))
    );
  }

  function markerAccepts(marker, code, q, side, context) {
    if (!code) return false;
    if (q.words) return Boolean(marker.word);
    if (side === "prefix" && marker.noPrefix) return false;
    const formatted = /[.,' ]/.test(q.raw) || q.mag > 1;
    if (marker.formatted && !formatted) return false;
    if (marker.formattedPrefix && side === "prefix" && !formatted) return false;
    if (marker.min && quantityValue(q, code, context) < marker.min) return false;
    return true;
  }

  function findPrefix(s, q, floor, context) {
    if (q.words) return null;
    const windowStart = Math.max(0, q.start - PREFIX_WINDOW);
    const m = PREFIX_RE.exec(s.slice(windowStart, q.start));
    if (!m) return null;
    let start = windowStart + m.index;
    if (start < floor) return null;

    const marker = lookupMarker(m[1], "prefix", context);
    if (!marker) return null;
    // "$-50" is negative, "CVE-2024" is not money.
    if (m[3] && LETTER_RE.test(m[1][m[1].length - 1])) return null;

    let code = resolveCode(marker.code, context);
    if (marker.code.startsWith("@")) {
      const before = CODE_BEFORE_RE.exec(s.slice(Math.max(floor, start - 8), start)); // "CAD $50"
      if (before && codeRefines(marker.code, before[1])) {
        code = before[1];
        start -= before[0].length;
      }
    } else if (marker.isCode && start > floor && /[$£¥]/.test(s[start - 1])) {
      start -= 1; // "$CAD 50"
    }

    if (!markerAccepts(marker, code, q, "prefix", context)) return null;
    return { start, marker, code, negative: Boolean(m[3]) };
  }

  function readTrailingCode(s, end, marker) {
    CODE_AFTER_RE.lastIndex = end;
    const m = CODE_AFTER_RE.exec(s);
    const code = m && (m[1] || m[2]);
    return code && codeRefines(marker.code, code) ? { code, end: CODE_AFTER_RE.lastIndex } : null;
  }

  function findSuffix(s, q, context) {
    SUFFIX_RE.lastIndex = q.end;
    const m = SUFFIX_RE.exec(s);
    if (!m) return null;
    let end = SUFFIX_RE.lastIndex;
    const marker = lookupMarker(m[3], "suffix", context);
    if (!marker) return null;
    if (m[2] && !marker.word) return null; // "10-dollar" yes, "10-$" no

    let extra = 0;
    const rest = s.slice(end, end + 40);
    if (/^\d/.test(rest) && !LETTER_RE.test(m[3])) {
      // French "5€50"; otherwise the symbol belongs to the next number ("3$10").
      if (m[3] !== "€" || m[1] || !/^\d{2}(?!\d)/.test(rest)) return null;
      extra = Number(rest.slice(0, 2)) / 100;
      end += 2;
    } else if (m[1] && (!marker.at || marker.at === "both") && /^\s*\d/.test(rest)) {
      // "Qty 2 $ 10.00": the marker prefixes the next number, unless that one has its own suffix.
      NUMBER_RE.lastIndex = end;
      const next = NUMBER_RE.exec(s);
      SUFFIX_RE.lastIndex = NUMBER_RE.lastIndex;
      if (next && !SUFFIX_RE.test(s)) return null;
    }

    let code = resolveCode(marker.code, context);
    const trailing = extra ? null : readTrailingCode(s, end, marker); // "50$ CAD"
    if (trailing) ({ code, end } = trailing);

    if (!markerAccepts(marker, code, q, "suffix", context)) return null;
    return { end, marker, code, extra };
  }

  // --- Putting it together ---

  const RANGE_GAP_RE = /^(?:\s?[-–—~〜～至到]\s?|\s(?:to|bis|до|تا|à)\s)$/;
  const isRangeGap = (gap) => gap.length <= 5 && RANGE_GAP_RE.test(gap);

  /** A number glued to other characters is an ID, version, or unit ("$5G", "1.2.3", "$5%"). */
  const headOk = (s, start) => !/(?:[A-Za-z0-9_#]|\d[.,:/])$/.test(s.slice(Math.max(0, start - 2), start));
  const tailOk = (s, end) => !/^(?:[A-Za-z0-9_%]|[.,:]\d)/.test(s.slice(end, end + 2));

  /** Low/high amounts, or null if this is not a plausible range. "1-2 million" scales both ends. */
  function rangeValues(low, high, code, context) {
    let a = quantityValue(low, code, context);
    const b = quantityValue(high, code, context);
    if (low.mag === 1 && high.mag > 1 && a < b / high.mag) a *= high.mag;
    return a > 0 && b > a ? [a, b] : null;
  }

  function isNegative(s, start, floor) {
    if (s[start - 1] !== "-" || start - 1 < floor) return false;
    const before = s.slice(floor, start - 1);
    if (before === "") return floor === 0;
    return /[\s(]$/.test(before) && !(floor > 0 && before.trim() === "");
  }

  function parse(text, context = {}) {
    const results = [];
    if (!text) return results;
    const s = normalize(text);
    const quantities = readQuantities(s, text, context);
    let floor = 0;

    for (let i = 0; i < quantities.length; i++) {
      const q = quantities[i];
      if (q.start < floor) continue;
      const next = quantities[i + 1];
      const ranged = next && !next.words && !q.words && isRangeGap(s.slice(q.end, next.start));

      let found = null;
      const prefix = findPrefix(s, q, floor, context);
      if (prefix) {
        const { marker } = prefix;
        let { code } = prefix;
        let last = q;
        let values = null;

        if (ranged && !findPrefix(s, next, q.end, context)) {
          const spaced = /\s/.test(s.slice(q.end, next.start));
          const after = s.slice(next.end, next.end + 8);
          const unrelated = spaced && /^\s?[A-Za-z]/.test(after) && !/^\s?(?:per|each|an?|[A-Z]{3})\b/.test(after);
          if (!unrelated) values = rangeValues(q, next, code, context);
          if (values) last = next;
        }

        let end = last.end;
        const trailing = readTrailingCode(s, end, marker); // "$50 CAD"
        if (trailing) ({ code, end } = trailing);
        if (tailOk(s, end)) {
          values = values || [quantityValue(q, code, context)];
          found = { start: prefix.start, end, code, values, marker, negative: prefix.negative };
        }
      }

      if (!found && headOk(s, q.start)) {
        const suffix = findSuffix(s, q, context);
        if (suffix) {
          const value = quantityValue(q, suffix.code, context) + suffix.extra;
          found = { start: q.start, end: suffix.end, code: suffix.code, values: [value], marker: suffix.marker };
        } else if (ranged) {
          const rangeSuffix = findSuffix(s, next, context);
          const values = rangeSuffix && rangeValues(q, next, rangeSuffix.code, context);
          if (values) {
            found = { start: q.start, end: rangeSuffix.end, code: rangeSuffix.code, values, marker: rangeSuffix.marker };
          }
        }
      }

      if (!found) continue;

      const mult = found.marker.mult || 1;
      let values = found.values.map((v) => v * mult);
      if (!values.every((v) => Number.isFinite(v) && v > 0)) continue;
      let { start } = found;
      if (values.length === 1) {
        const signBefore = isNegative(s, start, floor);
        if (signBefore) start -= 1;
        if (signBefore || found.negative) values = [-values[0]];
      }

      results.push({ start, end: found.end, code: found.code, values });
      floor = found.end;
    }
    return results;
  }

  /** Cheap check to skip text that cannot contain an amount. */
  const MAYBE_RE = new RegExp(
    `[\\d\\u0660-\\u0669\\u06f0-\\u06f9\\u0966-\\u096f\\u09e6-\\u09ef\\u0e50-\\u0e59\\uff10-\\uff19]|\\b${NUMBER_WORD}\\b`,
    "i"
  );
  const mayContainMoney = (text) => MAYBE_RE.test(text);

  globalThis.FireffectMoneyParser = { parse, mayContainMoney };
})();
