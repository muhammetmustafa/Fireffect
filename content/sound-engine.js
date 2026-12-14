/**
 * Synthesized hover SFX for onomatopoeia words (Web Audio API).
 */
(() => {
  if (globalThis.FireffectSoundEngine) return;

  /** @type {AudioContext | null} */
  let audioCtx = null;
  let lastPlayAt = 0;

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

  async function play(word) {
    const soundId = resolveSoundId(word);
    if (!soundId || !PLAYERS[soundId]) return false;

    const now = performance.now();
    if (now - lastPlayAt < 80) return false;
    lastPlayAt = now;

    const ctx = await ensureRunning();
    const master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    PLAYERS[soundId](ctx, master, ctx.currentTime + 0.01);
    return true;
  }

  function buildWordPattern() {
    const escaped = WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return new RegExp(`\\b(${escaped.join("|")})\\b`, "gi");
  }

  globalThis.FireffectSoundEngine = {
    WORDS,
    WORD_TO_SOUND,
    resolveSoundId,
    play,
    buildWordPattern,
  };
})();
