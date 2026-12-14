/**
 * Multi-source hover SFX playback engine (external audio + Web Audio synthesizer).
 */
(() => {
  if (globalThis.FireffectSoundEngine) return;

  /** @type {AudioContext | null} */
  let audioCtx = null;
  let lastPlayAt = 0;
  let playRequestId = 0;
  /** @type {{ source: AudioBufferSourceNode, gain: GainNode } | null} */
  let activeExternal = null;

  /** @type {Map<string, { kind: "audio" | "synth", buffer?: AudioBuffer, result: any }>} */
  const wordCache = new Map();
  /** @type {string[]} */
  let extraWords = [];

  const WORD_TO_SOUND = {
    ring: "bell-hi",
    ding: "bell-hi",
    dong: "bell-lo",
    clang: "bell-lo",
    beep: "beep",
    boop: "beep",
    buzz: "buzz",
    zap: "zap",
    click: "click",
    clack: "click",
    snap: "snap",
    pop: "pop",
    plop: "pop",
    clap: "clap",
    knock: "knock",
    tick: "tick",
    tock: "tock",
    thud: "thud",
    boom: "boom",
    bang: "bang",
    pow: "bang",
    crash: "crash",
    splash: "splash",
    drip: "drip",
    whoosh: "whoosh",
    swoosh: "whoosh",
    ouch: "ouch",
    ouchh: "ouch",
    oww: "ouch",
    boing: "boing",
    honk: "honk",
    quack: "quack",
    meow: "meow",
    woof: "woof",
    bark: "woof",
    hiss: "hiss",
    sizzle: "sizzle",
    crunch: "crunch",
  };

  const WORDS = Object.keys(WORD_TO_SOUND).sort((a, b) => b.length - a.length);

  function getContext() {
    if (!audioCtx) {
      audioCtx = new AudioContext();
    }
    return audioCtx;
  }

  async function ensureRunning() {
    const ctx = getContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    return ctx;
  }

  function envGain(ctx, start, attack, sustain, release, peak = 0.25) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(peak * 0.7, start + attack + sustain);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + sustain + release);
    return gain;
  }

  function tone(ctx, dest, { type = "sine", freq, endFreq, start, duration, peak = 0.22 }) {
    const osc = ctx.createOscillator();
    const gain = envGain(ctx, start, 0.01, Math.max(0.02, duration - 0.08), 0.06, peak);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  function noiseBuffer(ctx, seconds) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function noiseBurst(ctx, dest, { start, duration, peak = 0.2, filterFreq = 1200, filterType = "bandpass", q = 1 }) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, duration + 0.05);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    filter.Q.value = q;
    const gain = envGain(ctx, start, 0.005, duration * 0.35, duration * 0.55, peak);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(start);
    src.stop(start + duration + 0.05);
  }

  const PLAYERS = {
    "bell-hi"(ctx, dest, t) {
      tone(ctx, dest, { type: "sine", freq: 1320, endFreq: 1180, start: t, duration: 0.45, peak: 0.2 });
      tone(ctx, dest, { type: "sine", freq: 2640, start: t, duration: 0.25, peak: 0.08 });
    },
    "bell-lo"(ctx, dest, t) {
      tone(ctx, dest, { type: "sine", freq: 440, endFreq: 392, start: t, duration: 0.7, peak: 0.22 });
      tone(ctx, dest, { type: "triangle", freq: 880, start: t, duration: 0.35, peak: 0.06 });
    },
    beep(ctx, dest, t) {
      tone(ctx, dest, { type: "square", freq: 880, start: t, duration: 0.12, peak: 0.12 });
    },
    buzz(ctx, dest, t) {
      tone(ctx, dest, { type: "sawtooth", freq: 140, start: t, duration: 0.35, peak: 0.1 });
    },
    zap(ctx, dest, t) {
      tone(ctx, dest, { type: "sawtooth", freq: 900, endFreq: 120, start: t, duration: 0.22, peak: 0.14 });
      noiseBurst(ctx, dest, { start: t, duration: 0.12, peak: 0.08, filterFreq: 2500, q: 2 });
    },
    click(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.04, peak: 0.28, filterFreq: 3000, filterType: "highpass", q: 0.7 });
    },
    snap(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.05, peak: 0.3, filterFreq: 1800, q: 3 });
    },
    pop(ctx, dest, t) {
      tone(ctx, dest, { type: "sine", freq: 420, endFreq: 90, start: t, duration: 0.1, peak: 0.28 });
    },
    clap(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.08, peak: 0.25, filterFreq: 1600, filterType: "bandpass", q: 0.8 });
      noiseBurst(ctx, dest, { start: t + 0.03, duration: 0.06, peak: 0.18, filterFreq: 2200, q: 1 });
    },
    knock(ctx, dest, t) {
      tone(ctx, dest, { type: "sine", freq: 180, endFreq: 70, start: t, duration: 0.09, peak: 0.3 });
      tone(ctx, dest, { type: "sine", freq: 180, endFreq: 70, start: t + 0.12, duration: 0.09, peak: 0.25 });
    },
    tick(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.03, peak: 0.2, filterFreq: 4500, filterType: "highpass", q: 1 });
    },
    tock(ctx, dest, t) {
      tone(ctx, dest, { type: "triangle", freq: 220, start: t, duration: 0.06, peak: 0.16 });
    },
    thud(ctx, dest, t) {
      tone(ctx, dest, { type: "sine", freq: 90, endFreq: 40, start: t, duration: 0.25, peak: 0.35 });
      noiseBurst(ctx, dest, { start: t, duration: 0.12, peak: 0.1, filterFreq: 180, filterType: "lowpass", q: 0.5 });
    },
    boom(ctx, dest, t) {
      tone(ctx, dest, { type: "sine", freq: 70, endFreq: 28, start: t, duration: 0.55, peak: 0.4 });
      noiseBurst(ctx, dest, { start: t, duration: 0.35, peak: 0.18, filterFreq: 220, filterType: "lowpass", q: 0.6 });
    },
    bang(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.18, peak: 0.32, filterFreq: 600, filterType: "lowpass", q: 0.7 });
      tone(ctx, dest, { type: "square", freq: 120, endFreq: 50, start: t, duration: 0.15, peak: 0.12 });
    },
    crash(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.45, peak: 0.28, filterFreq: 2400, filterType: "bandpass", q: 0.5 });
      tone(ctx, dest, { type: "sawtooth", freq: 300, endFreq: 80, start: t, duration: 0.3, peak: 0.08 });
    },
    splash(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.3, peak: 0.2, filterFreq: 1400, filterType: "bandpass", q: 0.9 });
      tone(ctx, dest, { type: "sine", freq: 520, endFreq: 180, start: t, duration: 0.2, peak: 0.08 });
    },
    drip(ctx, dest, t) {
      tone(ctx, dest, { type: "sine", freq: 980, endFreq: 640, start: t, duration: 0.12, peak: 0.16 });
    },
    whoosh(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.4, peak: 0.18, filterFreq: 700, filterType: "bandpass", q: 0.7 });
      const filterSweep = ctx.createBiquadFilter();
      filterSweep.type = "bandpass";
      filterSweep.Q.value = 1.2;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx, 0.45);
      const gain = envGain(ctx, t, 0.05, 0.2, 0.2, 0.15);
      filterSweep.frequency.setValueAtTime(400, t);
      filterSweep.frequency.exponentialRampToValueAtTime(2800, t + 0.35);
      src.connect(filterSweep);
      filterSweep.connect(gain);
      gain.connect(dest);
      src.start(t);
      src.stop(t + 0.45);
    },
    ouch(ctx, dest, t) {
      tone(ctx, dest, { type: "square", freq: 420, endFreq: 160, start: t, duration: 0.35, peak: 0.12 });
      tone(ctx, dest, { type: "sawtooth", freq: 280, endFreq: 110, start: t + 0.05, duration: 0.3, peak: 0.06 });
    },
    boing(ctx, dest, t) {
      tone(ctx, dest, { type: "sine", freq: 220, endFreq: 660, start: t, duration: 0.18, peak: 0.2 });
      tone(ctx, dest, { type: "sine", freq: 660, endFreq: 180, start: t + 0.16, duration: 0.28, peak: 0.14 });
    },
    honk(ctx, dest, t) {
      tone(ctx, dest, { type: "sawtooth", freq: 311, start: t, duration: 0.28, peak: 0.12 });
      tone(ctx, dest, { type: "sawtooth", freq: 466, start: t, duration: 0.28, peak: 0.08 });
    },
    quack(ctx, dest, t) {
      tone(ctx, dest, { type: "square", freq: 340, endFreq: 240, start: t, duration: 0.14, peak: 0.12 });
      tone(ctx, dest, { type: "square", freq: 300, endFreq: 200, start: t + 0.12, duration: 0.12, peak: 0.1 });
    },
    meow(ctx, dest, t) {
      tone(ctx, dest, { type: "triangle", freq: 700, endFreq: 980, start: t, duration: 0.2, peak: 0.14 });
      tone(ctx, dest, { type: "triangle", freq: 980, endFreq: 520, start: t + 0.18, duration: 0.28, peak: 0.12 });
    },
    woof(ctx, dest, t) {
      tone(ctx, dest, { type: "sawtooth", freq: 180, endFreq: 110, start: t, duration: 0.16, peak: 0.14 });
      tone(ctx, dest, { type: "sawtooth", freq: 140, endFreq: 80, start: t + 0.14, duration: 0.18, peak: 0.12 });
    },
    hiss(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.4, peak: 0.12, filterFreq: 5000, filterType: "highpass", q: 0.6 });
    },
    sizzle(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.5, peak: 0.1, filterFreq: 4200, filterType: "bandpass", q: 1.4 });
    },
    crunch(ctx, dest, t) {
      noiseBurst(ctx, dest, { start: t, duration: 0.08, peak: 0.26, filterFreq: 1800, q: 2 });
      noiseBurst(ctx, dest, { start: t + 0.06, duration: 0.1, peak: 0.18, filterFreq: 900, filterType: "lowpass", q: 1 });
    },
  };

  function resolveSoundId(word) {
    return WORD_TO_SOUND[String(word || "").toLowerCase()] || null;
  }

  function stopActiveExternal(ctx) {
    if (!activeExternal) return;
    const { source, gain } = activeExternal;
    activeExternal = null;
    try {
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      source.stop(now + 0.07);
    } catch {
      // Source may have already ended.
    }
  }

  async function playSynth(word) {
    const soundId = resolveSoundId(word);
    if (!soundId || !PLAYERS[soundId]) return false;

    const ctx = await ensureRunning();
    stopActiveExternal(ctx);
    const master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    PLAYERS[soundId](ctx, master, ctx.currentTime + 0.01);
    return true;
  }

  async function decodeBase64Audio(ctx, base64) {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return ctx.decodeAudioData(bytes.buffer.slice(0));
  }

  async function playAudioBuffer(buffer, maxDuration = 5) {
    const ctx = await ensureRunning();
    stopActiveExternal(ctx);

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const gain = ctx.createGain();
    const start = ctx.currentTime + 0.01;
    const cap = Math.min(buffer.duration, Math.max(0.5, Number(maxDuration) || 5));

    gain.gain.setValueAtTime(0.85, start);
    if (buffer.duration > cap) {
      const fadeStart = Math.max(start, start + cap - 0.08);
      gain.gain.setValueAtTime(0.85, fadeStart);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + cap);
    }

    source.connect(gain);
    gain.connect(ctx.destination);

    const handle = { source, gain };
    activeExternal = handle;
    source.onended = () => {
      if (activeExternal === handle) {
        activeExternal = null;
      }
    };

    source.start(start, 0, cap + 0.02);
    return true;
  }

  async function playResolved(result) {
    if (!result || !result.ok) {
      return { ok: false, error: result?.error || "No sound to play." };
    }

    if (result.kind === "synth") {
      const played = await playSynth(result.word || result.soundId);
      return played ? { ok: true, result } : { ok: false, error: "Built-in synth could not play word." };
    }

    if (result.kind === "audio" && result.audioBase64) {
      try {
        const ctx = await ensureRunning();
        const buffer = await decodeBase64Audio(ctx, result.audioBase64);
        await playAudioBuffer(buffer, result.maxDuration);
        return { ok: true, result, buffer };
      } catch {
        return { ok: false, error: "Browser could not decode the returned audio file." };
      }
    }

    return { ok: false, error: "Unsupported sound payload." };
  }

  function updateElementTitle(element, matchedText, result) {
    if (!element || !result) return;
    if (result.kind === "audio" && result.title) {
      const by = result.author ? ` by ${result.author}` : "";
      const from = result.sourceName ? ` (${result.sourceName})` : "";
      element.title = `${matchedText} — "${result.title}"${by}${from}`;
    } else if (result.kind === "synth") {
      element.title = `${matchedText} — Built-in Synthesizer`;
    }
  }

  async function play(word, element = null) {
    const cleanWord = String(word || "").trim().toLowerCase();
    if (!cleanWord) return false;

    const now = performance.now();
    if (now - lastPlayAt < 80) return false;
    lastPlayAt = now;

    const reqId = ++playRequestId;

    const cached = wordCache.get(cleanWord);
    if (cached) {
      updateElementTitle(element, word, cached.result);
      if (cached.kind === "audio" && cached.buffer) {
        return playAudioBuffer(cached.buffer, cached.result?.maxDuration);
      }
      return playSynth(cleanWord);
    }

    if (typeof browser === "undefined" || !browser.runtime?.sendMessage) {
      return playSynth(cleanWord);
    }

    element?.classList?.add("fireffect-sfx-loading");
    try {
      const result = await browser.runtime.sendMessage({
        type: "resolve-sound",
        word: cleanWord,
      });

      if (!result?.ok) {
        return false;
      }

      if (result.kind === "synth") {
        wordCache.set(cleanWord, { kind: "synth", result });
        updateElementTitle(element, word, result);
        if (reqId === playRequestId) {
          return playSynth(cleanWord);
        }
        return true;
      }

      if (result.kind === "audio" && result.audioBase64) {
        const ctx = await ensureRunning();
        let buffer;
        try {
          buffer = await decodeBase64Audio(ctx, result.audioBase64);
        } catch {
          // Decoding failed; fall back to built-in synth if word has one.
          return playSynth(cleanWord);
        }
        wordCache.set(cleanWord, { kind: "audio", buffer, result });
        updateElementTitle(element, word, result);
        if (reqId === playRequestId) {
          return playAudioBuffer(buffer, result.maxDuration);
        }
        return true;
      }

      return false;
    } catch {
      return playSynth(cleanWord);
    } finally {
      element?.classList?.remove("fireffect-sfx-loading");
    }
  }

  function setExtraWords(words) {
    if (!Array.isArray(words)) {
      extraWords = [];
      return;
    }
    const clean = new Set();
    for (const w of words) {
      const s = String(w || "").trim().toLowerCase();
      if (s && /^[a-z0-9][a-z0-9_-]*$/i.test(s)) {
        clean.add(s);
      }
    }
    extraWords = Array.from(clean);
  }

  function clearCache() {
    wordCache.clear();
  }

  function getAllWords() {
    const combined = new Set([...WORDS, ...extraWords]);
    return Array.from(combined).sort((a, b) => b.length - a.length);
  }

  function buildWordPattern() {
    const allWords = getAllWords();
    const escaped = allWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return new RegExp(`\\b(${escaped.join("|")})\\b`, "gi");
  }

  globalThis.FireffectSoundEngine = {
    WORDS,
    WORD_TO_SOUND,
    resolveSoundId,
    play,
    playSynth,
    playResolved,
    setExtraWords,
    clearCache,
    getAllWords,
    buildWordPattern,
  };
})();
