/**
 * Pluggable sound-effect source resolver & fetcher (runs in background script).
 * Fetches remote search results and audio bytes with extension host permissions
 * so content scripts can decode & play via Web Audio API regardless of page CORS/CSP.
 */

const FireffectSoundResolver = (() => {
  const FETCH_TIMEOUT_MS = 7000;
  const MAX_AUDIO_BYTES = 3 * 1024 * 1024; // 3 MB safety limit
  const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
  const MANIFEST_TTL_MS = 10 * 60 * 1000; // 10 minutes
  const MAX_CACHE_ENTRIES = 150;

  const BUILTIN_WORD_TO_SOUND = {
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

  /** @type {Map<string, { value: any, expiresAt: number }>} */
  const resolvedCache = new Map();
  /** @type {Map<string, Promise<any>>} */
  const inFlight = new Map();
  /** @type {Map<string, { map: Record<string, string>, expiresAt: number }>} */
  const manifestCache = new Map();

  function clearCache() {
    resolvedCache.clear();
    manifestCache.clear();
  }

  function getCached(key) {
    const entry = resolvedCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      resolvedCache.delete(key);
      return null;
    }
    // Refresh LRU position.
    resolvedCache.delete(key);
    resolvedCache.set(key, entry);
    return entry.value;
  }

  function setCached(key, value) {
    if (resolvedCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = resolvedCache.keys().next().value;
      if (oldestKey !== undefined) resolvedCache.delete(oldestKey);
    }
    resolvedCache.set(key, {
      value,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  function decodeHtmlEntities(str) {
    return String(str || "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&#x27;/gi, "'")
      .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
      .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
  }

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    const chunks = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
    }
    return btoa(chunks.join(""));
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        ...options,
        signal: controller.signal,
        credentials: "omit",
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchAudioPayload(audioUrl) {
    if (!FireffectSoundSources.isHttpUrl(audioUrl)) {
      return { ok: false, error: "Invalid audio URL." };
    }

    let response;
    try {
      response = await fetchWithTimeout(audioUrl, { method: "GET" });
    } catch (err) {
      const msg = err?.name === "AbortError" ? "Audio download timed out." : "Network error fetching audio.";
      return { ok: false, error: msg };
    }

    if (!response.ok) {
      return { ok: false, error: `Audio server returned HTTP ${response.status}.` };
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("text/html") || contentType.includes("application/json")) {
      return { ok: false, error: `Expected audio, received ${contentType.split(";")[0]}.` };
    }

    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > MAX_AUDIO_BYTES) {
      return { ok: false, error: "Audio file exceeds 3 MB limit." };
    }

    const buffer = await response.arrayBuffer();
    if (!buffer || buffer.byteLength === 0) {
      return { ok: false, error: "Audio file was empty." };
    }
    if (buffer.byteLength > MAX_AUDIO_BYTES) {
      return { ok: false, error: "Audio file exceeds 3 MB limit." };
    }

    return {
      ok: true,
      audioBase64: arrayBufferToBase64(buffer),
      mimeType: contentType.split(";")[0] || "audio/mpeg",
      byteLength: buffer.byteLength,
    };
  }

  function parseFreesoundHtmlPlayers(html) {
    const players = [];
    const divRegex = /<div\b[^>]*class="[^"]*\bbw-player\b[^"]*"[^>]*>/gi;
    let match;

    while ((match = divRegex.exec(html)) !== null) {
      const tag = match[0];
      const getAttr = (attrName) => {
        const attrMatch = tag.match(new RegExp(`${attrName}="([^"]*)"`, "i"));
        return attrMatch ? decodeHtmlEntities(attrMatch[1]) : "";
      };

      const mp3 = getAttr("data-mp3");
      const ogg = getAttr("data-ogg");
      const previewUrl = FireffectSoundSources.isHttpUrl(mp3)
        ? mp3
        : FireffectSoundSources.isHttpUrl(ogg)
          ? ogg
          : "";

      if (!previewUrl) continue;

      players.push({
        soundId: getAttr("data-sound-id"),
        title: getAttr("data-title") || "Untitled sound",
        username: getAttr("data-username") || "",
        duration: Number(getAttr("data-duration")) || 0,
        downloads: Number(getAttr("data-num-downloads")) || 0,
        previewUrl,
      });
    }

    return players;
  }

  function pickBestFreesoundCandidate(candidates, sortMode) {
    if (!Array.isArray(candidates) || candidates.length === 0) return null;
    if (sortMode !== "relevance" || candidates.length === 1) {
      return candidates[0];
    }

    // Among top 5 relevant results, favor well-downloaded clips for cleaner SFX.
    const top = candidates.slice(0, 5);
    let best = top[0];
    for (const candidate of top) {
      if ((candidate.downloads || 0) > (best.downloads || 0)) {
        best = candidate;
      }
    }
    return best;
  }

  async function searchFreesoundApi(query, config) {
    const baseUrl = (config.baseUrl || "https://freesound.org").replace(/\/+$/, "");
    const maxDuration = config.maxDuration || 3.5;
    const sortMap = {
      relevance: "score",
      downloads: "downloads_desc",
      rating: "rating_desc",
    };
    const apiSort = sortMap[config.sort] || "score";

    const params = new URLSearchParams({
      query,
      filter: `duration:[0.05 TO ${maxDuration}]`,
      sort: apiSort,
      page_size: "5",
      fields: "id,name,previews,duration,username,num_downloads",
      token: config.apiKey,
    });

    const url = `${baseUrl}/apiv2/search/text/?${params.toString()}`;
    let response;
    try {
      response = await fetchWithTimeout(url, {
        headers: { Accept: "application/json" },
      });
    } catch (err) {
      const msg = err?.name === "AbortError" ? "Freesound API request timed out." : "Network error reaching Freesound API.";
      return { ok: false, error: msg };
    }

    if (response.status === 401 || response.status === 403) {
      return { ok: false, error: "Freesound API key was rejected (401/403)." };
    }
    if (!response.ok) {
      return { ok: false, error: `Freesound API returned HTTP ${response.status}.` };
    }

    let data;
    try {
      data = await response.json();
    } catch {
      return { ok: false, error: "Invalid JSON returned by Freesound API." };
    }

    const results = Array.isArray(data?.results) ? data.results : [];
    const candidates = results
      .map((item) => {
        const previews = item?.previews || {};
        const previewUrl =
          previews["preview-lq-mp3"] ||
          previews["preview-hq-mp3"] ||
          previews["preview-lq-ogg"] ||
          previews["preview-hq-ogg"] ||
          "";
        if (!FireffectSoundSources.isHttpUrl(previewUrl)) return null;
        return {
          soundId: item.id ? String(item.id) : "",
          title: String(item.name || "Untitled sound"),
          username: String(item.username || ""),
          duration: Number(item.duration) || 0,
          downloads: Number(item.num_downloads) || 0,
          previewUrl,
        };
      })
      .filter(Boolean);

    if (candidates.length === 0) {
      return { ok: false, error: `No Freesound matches found for "${query}".` };
    }

    return { ok: true, candidates };
  }

  async function searchFreesoundWeb(query, config) {
    const baseUrl = (config.baseUrl || "https://freesound.org").replace(/\/+$/, "");
    const maxDuration = config.maxDuration || 3.5;
    const sortMap = {
      relevance: "Automatic by relevance",
      downloads: "Downloads (most first)",
      rating: "Rating (highest first)",
    };
    const webSort = sortMap[config.sort] || sortMap.relevance;

    const params = new URLSearchParams({
      q: query,
      f: `duration:[0.05 TO ${maxDuration}]`,
      s: webSort,
    });

    const url = `${baseUrl}/search/?${params.toString()}`;
    let response;
    try {
      response = await fetchWithTimeout(url, {
        headers: { Accept: "text/html" },
      });
    } catch (err) {
      const msg = err?.name === "AbortError" ? "Freesound search timed out." : "Network error reaching freesound.org.";
      return { ok: false, error: msg };
    }

    if (!response.ok) {
      return { ok: false, error: `Freesound returned HTTP ${response.status}.` };
    }

    const html = await response.text();
    const candidates = parseFreesoundHtmlPlayers(html);
    if (candidates.length === 0) {
      return { ok: false, error: `No Freesound matches found for "${query}".` };
    }

    return { ok: true, candidates };
  }

  async function fetchJsonManifest(manifestUrl) {
    const cached = manifestCache.get(manifestUrl);
    if (cached && Date.now() < cached.expiresAt) {
      return { ok: true, map: cached.map };
    }

    let response;
    try {
      response = await fetchWithTimeout(manifestUrl, {
        headers: { Accept: "application/json" },
      });
    } catch (err) {
      const msg = err?.name === "AbortError" ? "JSON manifest request timed out." : "Network error fetching JSON manifest.";
      return { ok: false, error: msg };
    }

    if (!response.ok) {
      return { ok: false, error: `JSON manifest returned HTTP ${response.status}.` };
    }

    let parsed;
    try {
      parsed = await response.json();
    } catch {
      return { ok: false, error: "Remote manifest is not valid JSON." };
    }

    const rawEntries =
      parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.sounds && typeof parsed.sounds === "object"
        ? parsed.sounds
        : parsed;

    if (!rawEntries || typeof rawEntries !== "object" || Array.isArray(rawEntries)) {
      return { ok: false, error: "JSON manifest must be an object mapping words to URLs." };
    }

    const map = {};
    for (const [k, v] of Object.entries(rawEntries)) {
      const word = String(k || "").trim().toLowerCase();
      const url = String(v || "").trim();
      if (word && FireffectSoundSources.isHttpUrl(url)) {
        map[word] = url;
      }
    }

    manifestCache.set(manifestUrl, {
      map,
      expiresAt: Date.now() + MANIFEST_TTL_MS,
    });

    return { ok: true, map };
  }

  const PROVIDERS = {
    "builtin-synth": {
      async resolve(word, source) {
        const cleanWord = String(word || "").trim().toLowerCase();
        const soundId = BUILTIN_WORD_TO_SOUND[cleanWord] || null;
        if (!soundId) {
          return { ok: false, error: `Built-in synthesizer has no preset for "${cleanWord}".` };
        }
        return {
          ok: true,
          kind: "synth",
          word: cleanWord,
          soundId,
          title: soundId,
          sourceId: source.id,
          sourceName: source.name,
          sourceType: source.type,
        };
      },
    },

    freesound: {
      async resolve(word, source) {
        const cleanWord = String(word || "").trim().toLowerCase();
        const baseQuery = FireffectSoundSources.getQueryWord(cleanWord);
        const suffix = String(source.config?.querySuffix || "").trim();
        const query = suffix ? `${baseQuery} ${suffix}` : baseQuery;

        const searchResult = source.config?.apiKey
          ? await searchFreesoundApi(query, source.config)
          : await searchFreesoundWeb(query, source.config);

        if (!searchResult.ok) {
          return searchResult;
        }

        const chosen = pickBestFreesoundCandidate(searchResult.candidates, source.config?.sort || "relevance");
        if (!chosen) {
          return { ok: false, error: `No playable preview found on Freesound for "${query}".` };
        }

        const audio = await fetchAudioPayload(chosen.previewUrl);
        if (!audio.ok) {
          return audio;
        }

        const baseUrl = (source.config?.baseUrl || "https://freesound.org").replace(/\/+$/, "");
        return {
          ok: true,
          kind: "audio",
          word: cleanWord,
          audioBase64: audio.audioBase64,
          mimeType: audio.mimeType,
          title: chosen.title,
          author: chosen.username,
          duration: chosen.duration,
          maxDuration: source.config?.maxDuration || 3.5,
          pageUrl: chosen.soundId ? `${baseUrl}/s/${chosen.soundId}/` : baseUrl,
          sourceId: source.id,
          sourceName: source.name,
          sourceType: source.type,
        };
      },
    },

    "url-template": {
      async resolve(word, source) {
        const cleanWord = String(word || "").trim().toLowerCase();
        const queryWord = FireffectSoundSources.getQueryWord(cleanWord);
        const soundId = BUILTIN_WORD_TO_SOUND[cleanWord] || queryWord;
        const template = String(source.config?.urlTemplate || "").trim();

        const targetUrl = template
          .replace(/\{word\}/gi, encodeURIComponent(cleanWord))
          .replace(/\{query\}/gi, encodeURIComponent(queryWord))
          .replace(/\{sound\}/gi, encodeURIComponent(soundId));

        const audio = await fetchAudioPayload(targetUrl);
        if (!audio.ok) {
          return audio;
        }

        return {
          ok: true,
          kind: "audio",
          word: cleanWord,
          audioBase64: audio.audioBase64,
          mimeType: audio.mimeType,
          title: cleanWord,
          maxDuration: source.config?.maxDuration || 5,
          pageUrl: targetUrl,
          sourceId: source.id,
          sourceName: source.name,
          sourceType: source.type,
        };
      },
    },

    "json-map": {
      async resolve(word, source) {
        const cleanWord = String(word || "").trim().toLowerCase();
        const queryWord = FireffectSoundSources.getQueryWord(cleanWord);
        const soundId = BUILTIN_WORD_TO_SOUND[cleanWord] || "";

        let map = source.config?.entries || {};
        if (source.config?.mode === "url") {
          const manifestResult = await fetchJsonManifest(source.config.manifestUrl);
          if (!manifestResult.ok) return manifestResult;
          map = manifestResult.map;
        }

        const audioUrl = map[cleanWord] || map[queryWord] || (soundId ? map[soundId] : "") || "";
        if (!audioUrl) {
          return { ok: false, error: `No mapping found for "${cleanWord}".` };
        }

        const audio = await fetchAudioPayload(audioUrl);
        if (!audio.ok) {
          return audio;
        }

        return {
          ok: true,
          kind: "audio",
          word: cleanWord,
          audioBase64: audio.audioBase64,
          mimeType: audio.mimeType,
          title: cleanWord,
          maxDuration: source.config?.maxDuration || 5,
          pageUrl: audioUrl,
          sourceId: source.id,
          sourceName: source.name,
          sourceType: source.type,
        };
      },
    },
  };

  function registerProvider(type, provider) {
    if (type && provider && typeof provider.resolve === "function") {
      PROVIDERS[type] = provider;
    }
  }

  function buildSourceSignature(source) {
    return JSON.stringify({
      id: source.id,
      type: source.type,
      config: source.config,
    });
  }

  async function resolveWithSingleSource(word, source, bypassCache = false) {
    const provider = PROVIDERS[source.type];
    if (!provider) {
      return { ok: false, error: `Unsupported source type "${source.type}".` };
    }

    const cleanWord = String(word || "").trim().toLowerCase();
    if (!cleanWord) {
      return { ok: false, error: "Empty sound word." };
    }

    const cacheKey = `${buildSourceSignature(source)}::${cleanWord}`;
    if (!bypassCache && source.type !== "builtin-synth") {
      const cached = getCached(cacheKey);
      if (cached) return cached;
      if (inFlight.has(cacheKey)) {
        return inFlight.get(cacheKey);
      }
    }

    const promise = (async () => {
      try {
        const result = await provider.resolve(cleanWord, source);
        if (result?.ok && source.type !== "builtin-synth") {
          setCached(cacheKey, result);
        }
        return result || { ok: false, error: "No sound returned." };
      } catch (err) {
        return { ok: false, error: err?.message || "Unexpected source error." };
      } finally {
        inFlight.delete(cacheKey);
      }
    })();

    if (!bypassCache && source.type !== "builtin-synth") {
      inFlight.set(cacheKey, promise);
    }

    return promise;
  }

  async function resolveSound(word, sources, options = {}) {
    const normalized = FireffectSoundSources.normalizeSources(sources);
    const { preferredSourceId = "auto", onlySourceId = null, bypassCache = false } = options;

    if (onlySourceId) {
      const target = normalized.find((src) => src.id === onlySourceId);
      if (!target) {
        return { ok: false, error: "Sound source not found." };
      }
      return resolveWithSingleSource(word, target, bypassCache);
    }

    let candidates = normalized.filter((src) => src.enabled !== false);
    if (preferredSourceId && preferredSourceId !== "auto") {
      const preferred = normalized.find((src) => src.id === preferredSourceId);
      if (preferred) {
        candidates = [preferred, ...candidates.filter((src) => src.id !== preferred.id)];
      }
    }

    if (candidates.length === 0) {
      return { ok: false, error: "No sound sources are enabled." };
    }

    const attempts = [];
    for (const source of candidates) {
      const result = await resolveWithSingleSource(word, source, bypassCache);
      if (result?.ok) {
        return result;
      }
      attempts.push({
        sourceId: source.id,
        sourceName: source.name,
        error: result?.error || "Failed",
      });
    }

    return {
      ok: false,
      error: attempts[0]?.error || "No enabled sound source matched this word.",
      attempts,
    };
  }

  async function collectExtraWords(sources) {
    const words = new Set(FireffectSoundSources.collectInlineWords(sources));
    for (const src of sources || []) {
      if (!src || src.enabled === false) continue;
      if (src.type === "json-map" && src.config?.mode === "url" && src.config.manifestUrl) {
        const res = await fetchJsonManifest(src.config.manifestUrl);
        if (res.ok) {
          for (const key of Object.keys(res.map)) {
            words.add(key.toLowerCase());
          }
        }
      }
    }
    return Array.from(words);
  }

  return {
    registerProvider,
    resolveSound,
    collectExtraWords,
    clearCache,
    parseFreesoundHtmlPlayers,
  };
})();

if (typeof globalThis !== "undefined") {
  globalThis.FireffectSoundResolver = FireffectSoundResolver;
}
