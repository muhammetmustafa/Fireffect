/**
 * Offline NLP for sound-effect words. No network, no page data leaves the device.
 *
 * Pipeline: tokenize → POS-tag → decide whether a match is a sound in context.
 * "storage ring" is an object; "the phone will ring" is a sound.
 *
 * isSoundUse(word, text, start?) → boolean
 * findSoundMatches(text, words) → [{ start, end, word }]
 */
(() => {
  if (globalThis.FireffectSoundSense) return;

  const setOf = (str) => new Set(str.split(/\s+/).filter(Boolean));

  const ALWAYS_SOUND = setOf(
    "ding dong clang beep boop plop whoosh swoosh ouch ouchh oww boing honk quack meow woof sizzle pow clack tock"
  );

  const AMBIGUOUS = setOf(
    "ring buzz zap click snap pop clap knock tick thud boom bang crash splash drip bark hiss crunch"
  );

  const DET = setOf(
    "a an the this that these those my your his her its our their some any no every each another"
  );
  const PRON = setOf("i you he she it we they me him us them who whom whose which what");
  const PREP = setOf(
    "of in on at to for from with by into onto over under about around through after before against between"
  );
  const CONJ = setOf("and or but nor so yet if than as when while");
  const AUX = setOf(
    "is are was were be been being am do does did have has had will would shall should can could may might must"
  );
  const NEG = setOf("not never");
  const ADV = setOf("then just already still also very suddenly softly loudly faintly again out up down");
  const SOUND_ADJ = setOf(
    "loud faint soft sharp sudden distant tiny small quiet noisy muffled echoing piercing deafening dull hollow metallic"
  );
  const HEAR = setOf("hear hears heard hearing listen listens listened sound sounds sounded sounded");
  const SOUND_NOUN = setOf("sound sounds noise noises");
  const CARTOON_VERB = setOf("went goes go going");

  const COMMON_VERB = setOf(
    "went goes go going said says say yelled yell heard hear listen rang ring ringing click clicked clicking pop popped snap snapped crash crashed boom boomed bang banged knock knocked tick ticked buzz buzzed bark barked hiss hissed splash splashed drip dripped crunch crunched clap clapped thud thudded zap zapped make makes made give gives gave put puts wore wear worn"
  );
  const COMMON_ADJ = setOf(
    "big little large small tiny huge great good bad new old young long short high low loud faint soft sharp sudden distant quiet gold silver wooden plastic metal electric sonic baby economic credit time right left double mouse wedding boxing class"
  );
  const COMMON_NOUN = setOf(
    "storage phone telephone doorbell bell alarm door clock tree dog cat hall water bottle toe cartoon fox music culture star page screen market computer browser system course election bean beans insect bite coffee irrigation balloon question finger jewelry jewellery diamond wedding collider accelerator saturn box cut word hair theory diet buzz"
  );

  /** Nouns that name a source of this sound, so "phone ring" stays a sound. */
  const SOUND_SOURCE = {
    ring: setOf("phone telephone doorbell bell alarm door tone ringtone"),
    click: setOf("mouse switch lock camera"),
    knock: setOf("door gate"),
    tick: setOf("clock watch"),
    bark: setOf("dog dogs"),
    buzz: setOf("bee bees fly alarm phone"),
    honk: setOf("horn goose"),
    hiss: setOf("snake steam"),
    drip: setOf("tap faucet"),
    clap: setOf("thunder hand hands"),
    boom: setOf("cannon explosion thunder"),
    crash: setOf("wave waves cymbal glass"),
    pop: setOf("balloon cork bubble"),
    snap: setOf("finger twig whip"),
    bang: setOf("door gun drum"),
    splash: setOf("water wave"),
    crunch: setOf("gravel snow"),
    thud: setOf("foot footsteps"),
  };

  /** Previous word that makes the match an object or non-sound sense. */
  const OBJECT_PREV = {
    ring: setOf(
      "storage wedding engagement diamond gold silver class boxing tree onion smoke key napkin signet piston packing slip annual growth championship finger jewel jewelry jewellery"
    ),
    click: setOf("right left double mouse button"),
    pop: setOf("soda lolly"),
    bark: setOf("tree pine oak birch cinnamon"),
    boom: setOf("baby economic sonic"),
    crash: setOf("market computer browser system stock"),
    splash: setOf("front"),
    drip: setOf("coffee iv"),
    tick: setOf("wood deer"),
    bang: setOf("big"),
    crunch: setOf("credit time"),
    snap: setOf("cold"),
  };

  /** Next word that makes the match a modifier of a non-sound noun. */
  const OBJECT_NEXT = {
    ring: setOf("finger road bearer"),
    click: setOf("here bait chemistry beetle"),
    pop: setOf("music culture star art song quiz chart concert idol"),
    crash: setOf("course diet landing"),
    boom: setOf("box town times"),
    splash: setOf("page screen guard of"),
    drip: setOf("coffee irrigation feed pan"),
    tick: setOf("bite box mark"),
    bang: setOf("for"),
    buzz: setOf("cut word kill"),
    snap: setOf("election beans decision judgment pea peas"),
    bark: setOf("beetle"),
    knock: setOf("effect"),
    crunch: setOf("time"),
  };

  const RING_OBJECT_CUE = setOf(
    "wedding marriage jewel jewelry jewellery diamond finger fiance fiancé engagement boxing wrestle wrestling collider accelerator storage saturn piston napkin wore wear worn radiance light fire glow halo smoke keys stone"
  );
  const RING_FORM_VERB = setOf("form forms formed forming draw draws drew drawing drawn");
  const RING_SOUND_CUE = setOf(
    "phone telephone doorbell bell alarm heard hear rang loud tone call incoming ringtone"
  );

  const TOKEN_RE = /[A-Za-z]+(?:'[A-Za-z]+)?|[0-9]+(?:[.,][0-9]+)?|[^\sA-Za-z0-9]/g;

  function tokenize(text) {
    const tokens = [];
    const re = new RegExp(TOKEN_RE.source, "g");
    let match;
    while ((match = re.exec(text)) !== null) {
      tokens.push({
        raw: match[0],
        lower: match[0].toLowerCase(),
        start: match.index,
        end: match.index + match[0].length,
      });
    }
    return tokens;
  }

  function isPunct(token) {
    return token && /^[^\sA-Za-z0-9]$/.test(token.raw);
  }

  function isWord(token) {
    return token && /[A-Za-z]/.test(token.raw);
  }

  function neighbor(tokens, index, dir) {
    for (let i = index + dir; i >= 0 && i < tokens.length; i += dir) {
      if (isWord(tokens[i]) || isPunct(tokens[i])) return { token: tokens[i], index: i };
    }
    return { token: null, index: -1 };
  }

  function tagTokens(tokens) {
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      const w = token.lower;
      if (isPunct(token)) {
        token.pos = "PUNCT";
        continue;
      }
      if (/^[0-9]/.test(token.raw)) {
        token.pos = "NUM";
        continue;
      }
      if (DET.has(w)) token.pos = "DET";
      else if (PRON.has(w)) token.pos = "PRON";
      else if (AUX.has(w)) token.pos = "AUX";
      else if (PREP.has(w)) token.pos = w === "to" ? "TO" : "PREP";
      else if (CONJ.has(w)) token.pos = "CONJ";
      else if (NEG.has(w)) token.pos = "NEG";
      else if (ADV.has(w) || /ly$/.test(w)) token.pos = "ADV";
      else if (SOUND_ADJ.has(w) || COMMON_ADJ.has(w)) token.pos = "ADJ";
      else if (COMMON_VERB.has(w) && !AMBIGUOUS.has(w) && !ALWAYS_SOUND.has(w)) token.pos = "VERB";
      else if (COMMON_NOUN.has(w) && !AMBIGUOUS.has(w)) token.pos = "NOUN";
      else token.pos = null;
    }

    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (token.pos) continue;
      const prev = neighbor(tokens, i, -1).token;
      const next = neighbor(tokens, i, 1).token;
      const w = token.lower;
      const inflectedVerb =
        !AMBIGUOUS.has(w) && !ALWAYS_SOUND.has(w) && (/(?:ed|ing)$/.test(w) || (/s$/.test(w) && !/ss$/.test(w)));

      if (prev && (prev.pos === "AUX" || prev.pos === "TO" || prev.lower === "to")) {
        token.pos = "VERB";
      } else if (prev && prev.pos === "PRON") {
        token.pos = "VERB";
      } else if (prev && prev.pos === "NOUN" && inflectedVerb && next && next.pos !== "NOUN") {
        token.pos = "VERB";
      } else if (inflectedVerb && /(?:ed|ing)$/.test(w) && prev && (prev.pos === "DET" || prev.pos === "ADJ")) {
        token.pos = "NOUN";
      } else if (inflectedVerb && /(?:ed|ing)$/.test(w)) {
        token.pos = "VERB";
      } else if (prev && (prev.pos === "DET" || prev.pos === "ADJ" || prev.pos === "PREP" || prev.pos === "NUM")) {
        token.pos = "NOUN";
      } else if (prev && (prev.pos === "NOUN" || prev.pos === "PROPN")) {
        token.pos = "NOUN";
      } else if (next && next.pos === "NOUN") {
        token.pos = "NOUN";
      } else {
        token.pos = "NOUN";
      }
    }

    return tokens;
  }

  function sentenceBounds(tokens, hitIndex) {
    let start = 0;
    let end = tokens.length;
    for (let i = hitIndex - 1; i >= 0; i -= 1) {
      if (tokens[i].pos === "PUNCT" && /[.!?]/.test(tokens[i].raw)) {
        start = i + 1;
        break;
      }
    }
    for (let i = hitIndex + 1; i < tokens.length; i += 1) {
      if (tokens[i].pos === "PUNCT" && /[.!?]/.test(tokens[i].raw)) {
        end = i + 1;
        break;
      }
    }
    return { start, end };
  }

  function findHit(tokens, start, word) {
    const lower = word.toLowerCase();
    return tokens.findIndex(
      (token) => token.start === start || (token.lower === lower && token.start <= start && token.end > start)
    );
  }

  function windowWords(tokens, hitIndex, radius) {
    const out = [];
    for (let i = Math.max(0, hitIndex - radius); i <= Math.min(tokens.length - 1, hitIndex + radius); i += 1) {
      if (i !== hitIndex && isWord(tokens[i])) out.push(tokens[i].lower);
    }
    return out;
  }

  function sentenceWords(tokens, bounds) {
    const out = [];
    for (let i = bounds.start; i < bounds.end; i += 1) {
      if (isWord(tokens[i])) out.push(tokens[i].lower);
    }
    return out;
  }

  function isOnomatopoeic(hit, tokens, hitIndex) {
    if (hit.raw.length > 1 && hit.raw === hit.raw.toUpperCase()) return true;
    const next = tokens[hitIndex + 1];
    if (next && next.raw === "!") return true;
    const prevWord = neighbor(tokens, hitIndex, -1).token;
    const nextWord = neighbor(tokens, hitIndex, 1).token;
    if (prevWord && prevWord.lower === hit.lower) return true;
    if (nextWord && nextWord.lower === hit.lower) return true;
    return false;
  }

  function objectVerbFrame(lemma, hit, tokens, hitIndex) {
    const next = neighbor(tokens, hitIndex, 1).token;
    const prev = neighbor(tokens, hitIndex, -1).token;
    const next2 = next ? neighbor(tokens, tokens.indexOf(next), 1).token : null;
    if (lemma === "click" && next && (next.lower === "here" || next.lower === "on" || next.pos === "DET")) {
      return true;
    }
    if (lemma === "pop" && next && next.lower === "the" && next2 && next2.lower === "question") return true;
    if (lemma === "ring" && next && (next.lower === "up" || next.lower === "true")) return true;
    if (lemma === "crash" && next && next.pos === "DET") return true;
    if (lemma === "buzz" && prev && prev.lower === "give") return true;
    return false;
  }

  /** Words after "ring of", used to tell a circle of light from a bell's ring. */
  function ofPhraseWords(tokens, hitIndex) {
    const next = neighbor(tokens, hitIndex, 1);
    if (!next.token || next.token.lower !== "of") return null;
    const words = [];
    for (let i = next.index + 1; i < tokens.length; i += 1) {
      if (isPunct(tokens[i]) && /[.!?,;:]/.test(tokens[i].raw)) break;
      if (!isWord(tokens[i])) continue;
      if (tokens[i].pos === "VERB" && words.length > 0) break;
      words.push(tokens[i].lower);
    }
    return words;
  }

  function ringOfSoundSource(tokens, hitIndex) {
    const words = ofPhraseWords(tokens, hitIndex);
    if (!words) return false;
    const sources = SOUND_SOURCE.ring;
    return words.some((w) => sources.has(w));
  }

  function hasLocalSoundEvidence(lemma, hit, tokens, hitIndex, bounds) {
    const prev = neighbor(tokens, hitIndex, -1).token;
    const next = neighbor(tokens, hitIndex, 1).token;
    const nearby = windowWords(tokens, hitIndex, 4);
    const sources = SOUND_SOURCE[lemma];

    if (prev && (SOUND_ADJ.has(prev.lower) || HEAR.has(prev.lower) || CARTOON_VERB.has(prev.lower))) return true;
    if (prev && sources && sources.has(prev.lower)) return true;
    if (next && SOUND_NOUN.has(next.lower)) return true;
    if (prev && prev.pos === "DET") {
      const beforeDet = neighbor(tokens, neighbor(tokens, hitIndex, -1).index, -1).token;
      if (beforeDet && (HEAR.has(beforeDet.lower) || SOUND_ADJ.has(beforeDet.lower))) return true;
    }
    if (nearby.some((w) => SOUND_NOUN.has(w))) return true;
    if (prev && lemma === "ring" && RING_SOUND_CUE.has(prev.lower)) return true;
    if (lemma === "ring" && ringOfSoundSource(tokens, hitIndex)) return true;
    if (hit.pos === "VERB") return true;
    return false;
  }

  function hasLocalObjectEvidence(lemma, hit, tokens, hitIndex) {
    const prev = neighbor(tokens, hitIndex, -1).token;
    const next = neighbor(tokens, hitIndex, 1).token;
    const prevSet = OBJECT_PREV[lemma];
    const nextSet = OBJECT_NEXT[lemma];

    if (prev && prevSet && prevSet.has(prev.lower)) return true;
    if (next && nextSet && nextSet.has(next.lower)) return true;

    if (lemma === "ring" && prev && prev.lower === "of") {
      const before = neighbor(tokens, neighbor(tokens, hitIndex, -1).index, -1).token;
      if (before && (before.lower === "ring" || RING_OBJECT_CUE.has(before.lower))) return true;
    }
    if (lemma === "ring" && ofPhraseWords(tokens, hitIndex) && !ringOfSoundSource(tokens, hitIndex)) {
      return true;
    }
    if (lemma === "ring" && prev && prev.pos === "DET") {
      const beforeDet = neighbor(tokens, neighbor(tokens, hitIndex, -1).index, -1).token;
      if (beforeDet && RING_FORM_VERB.has(beforeDet.lower)) return true;
    }
    if (lemma === "splash" && next && next.lower === "of") return true;
    if (lemma === "click" && prev && (prev.lower === "right" || prev.lower === "left" || prev.lower === "double")) {
      return true;
    }

    if (
      prev &&
      hit.pos === "NOUN" &&
      (prev.pos === "NOUN" || prev.pos === "PROPN") &&
      !(SOUND_SOURCE[lemma] && SOUND_SOURCE[lemma].has(prev.lower)) &&
      !SOUND_ADJ.has(prev.lower)
    ) {
      return true;
    }

    if (next && next.pos === "NOUN" && hit.pos === "NOUN" && nextSet && nextSet.has(next.lower)) return true;
    if (next && next.pos === "NOUN" && !SOUND_NOUN.has(next.lower) && OBJECT_NEXT[lemma]?.has(next.lower)) {
      return true;
    }

    return false;
  }

  function hasSentenceObjectEvidence(lemma, tokens, bounds) {
    const sent = sentenceWords(tokens, bounds);
    if (lemma === "ring" && sent.some((w) => RING_OBJECT_CUE.has(w))) return true;
    if (lemma === "bark" && sent.some((w) => w === "tree" || w === "pine" || w === "oak")) return true;
    if (lemma === "crash" && sent.some((w) => w === "market" || w === "computer" || w === "browser" || w === "stock")) {
      return true;
    }
    if (lemma === "boom" && sent.some((w) => w === "economic" || w === "economy" || w === "baby")) return true;
    if (lemma === "pop" && sent.some((w) => w === "music" || w === "culture" || w === "chart")) return true;
    if (lemma === "tick" && sent.some((w) => w === "insect" || w === "bite" || w === "lyme")) return true;
    if (lemma === "crunch" && sent.some((w) => w === "credit" || w === "budget")) return true;
    if (lemma === "splash" && sent.some((w) => w === "color" || w === "colour" || w === "paint")) return true;
    return false;
  }

  function indexOfWord(text, lemma) {
    const re = new RegExp(`\\b${lemma.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    const match = re.exec(text);
    return match ? match.index : -1;
  }

  /**
   * @param {string} word
   * @param {string} text surrounding sentence or block
   * @param {number} [start] index of this occurrence in `text`
   */
  function isSoundUse(word, text, start) {
    const lemma = String(word || "")
      .trim()
      .toLowerCase();
    if (!lemma) return false;
    if (ALWAYS_SOUND.has(lemma)) return true;

    const source = String(text || "");
    const at = Number.isInteger(start) ? start : indexOfWord(source, lemma);
    if (at < 0) return !AMBIGUOUS.has(lemma);

    const tokens = tagTokens(tokenize(source));
    const hitIndex = findHit(tokens, at, lemma);
    if (hitIndex < 0) return !AMBIGUOUS.has(lemma);

    const hit = tokens[hitIndex];
    const bounds = sentenceBounds(tokens, hitIndex);

    if (isOnomatopoeic(hit, tokens, hitIndex)) return true;
    if (hit.pos === "VERB" && objectVerbFrame(lemma, hit, tokens, hitIndex)) return false;
    if (hasLocalObjectEvidence(lemma, hit, tokens, hitIndex)) return false;
    if (hasLocalSoundEvidence(lemma, hit, tokens, hitIndex, bounds)) return true;
    if (hasSentenceObjectEvidence(lemma, tokens, bounds)) {
      const sent = sentenceWords(tokens, bounds);
      const soundCue =
        sent.some((w) => HEAR.has(w) || SOUND_NOUN.has(w) || SOUND_ADJ.has(w)) ||
        (lemma === "ring" && sent.some((w) => RING_SOUND_CUE.has(w)));
      if (!soundCue) return false;
    }

    if (!AMBIGUOUS.has(lemma) && !ALWAYS_SOUND.has(lemma)) {
      const prev = neighbor(tokens, hitIndex, -1).token;
      if (prev && (prev.pos === "NOUN" || prev.pos === "PROPN") && hit.pos === "NOUN") return false;
    }

    return true;
  }

  function findSoundMatches(text, words) {
    const source = String(text || "");
    const list = Array.from(words || [])
      .map((w) => String(w || "").trim().toLowerCase())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (!source || list.length === 0) return [];

    const escaped = list.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const re = new RegExp(`\\b(${escaped.join("|")})\\b`, "gi");
    const matches = [];
    let match;
    while ((match = re.exec(source)) !== null) {
      if (isSoundUse(match[0], source, match.index)) {
        matches.push({ start: match.index, end: match.index + match[0].length, word: match[0] });
      }
    }
    return matches;
  }

  globalThis.FireffectSoundSense = {
    ALWAYS_SOUND,
    AMBIGUOUS,
    isSoundUse,
    findSoundMatches,
  };
})();
