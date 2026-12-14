/**
 * Shared sound-effect source definitions, defaults, and validation.
 * Loaded by background, options, and popup.
 */

const FireffectSoundSources = (() => {
  const SOURCE_TYPES = {
    freesound: {
      id: "freesound",
      label: "Freesound",
      description: "Search and stream SFX previews from freesound.org",
    },
    "url-template": {
      id: "url-template",
      label: "URL Template",
      description: "Fetch audio from a URL pattern with {word}, {sound}, or {query}",
    },
    "json-map": {
      id: "json-map",
      label: "JSON Map",
      description: "Map specific words to audio URLs (inline JSON or remote URL)",
    },
    "builtin-synth": {
      id: "builtin-synth",
      label: "Built-in",
      description: "Offline synthesized sound effects via Web Audio API",
    },
  };

  const FREESOUND_SORTS = ["relevance", "downloads", "rating"];

  const WORD_QUERY_ALIASES = {
    ouchh: "ouch",
    oww: "ouch",
    swoosh: "whoosh",
    clack: "click",
    pow: "punch",
  };

  function generateId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `src-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function clampDuration(value, fallback = 3.5) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(15, Math.max(0.5, Math.round(num * 10) / 10));
  }

  function isHttpUrl(urlString) {
    try {
      const parsed = new URL(String(urlString || "").trim());
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }

  function normalizeBaseUrl(urlString, fallback = "https://freesound.org") {
    const trimmed = String(urlString || "").trim().replace(/\/+$/, "");
    if (!trimmed) return fallback;
    return isHttpUrl(trimmed) ? trimmed : fallback;
  }

  function createDefaultSources() {
    const now = Date.now();
    return [
      {
        id: "freesound-default",
        type: "freesound",
        name: "Freesound (freesound.org)",
        enabled: true,
        builtIn: false,
        config: {
          baseUrl: "https://freesound.org",
          apiKey: "",
          sort: "relevance",
          maxDuration: 3.5,
          querySuffix: "",
        },
        createdAt: now,
      },
      {
        id: "builtin-synth",
        type: "builtin-synth",
        name: "Built-in Synthesizer",
        enabled: true,
        builtIn: true,
        config: {},
        createdAt: now + 1,
      },
    ];
  }

  function normalizeEntriesMap(raw) {
    const result = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
    for (const [key, value] of Object.entries(raw)) {
      const word = String(key || "").trim().toLowerCase();
      const url = String(value || "").trim();
      if (word && isHttpUrl(url)) {
        result[word] = url;
      }
    }
    return result;
  }

  function normalizeConfig(type, rawConfig) {
    const cfg = rawConfig && typeof rawConfig === "object" ? rawConfig : {};

    if (type === "freesound") {
      return {
        baseUrl: normalizeBaseUrl(cfg.baseUrl, "https://freesound.org"),
        apiKey: String(cfg.apiKey || "").trim(),
        sort: FREESOUND_SORTS.includes(cfg.sort) ? cfg.sort : "relevance",
        maxDuration: clampDuration(cfg.maxDuration, 3.5),
        querySuffix: String(cfg.querySuffix || "").trim().slice(0, 80),
      };
    }

    if (type === "url-template") {
      return {
        urlTemplate: String(cfg.urlTemplate || "").trim(),
        maxDuration: clampDuration(cfg.maxDuration, 5),
      };
    }

    if (type === "json-map") {
      const mode = cfg.mode === "url" ? "url" : "inline";
      return {
        mode,
        manifestUrl: String(cfg.manifestUrl || "").trim(),
        entries: normalizeEntriesMap(cfg.entries),
        maxDuration: clampDuration(cfg.maxDuration, 5),
      };
    }

    return {};
  }

  function normalizeSource(raw) {
    if (!raw || typeof raw !== "object") return null;
    const type = SOURCE_TYPES[raw.type] ? raw.type : null;
    if (!type) return null;

    const defaultName =
      type === "freesound"
        ? "Freesound (freesound.org)"
        : type === "builtin-synth"
          ? "Built-in Synthesizer"
          : SOURCE_TYPES[type].label;

    return {
      id: String(raw.id || generateId()),
      type,
      name: String(raw.name || "").trim() || defaultName,
      enabled: raw.enabled !== false,
      builtIn: type === "builtin-synth" && raw.builtIn !== false,
      config: normalizeConfig(type, raw.config),
      createdAt: Number(raw.createdAt) || Date.now(),
    };
  }

  function normalizeSources(list) {
    if (!Array.isArray(list) || list.length === 0) {
      return createDefaultSources();
    }
    const normalized = [];
    const seenIds = new Set();
    for (const item of list) {
      const src = normalizeSource(item);
      if (!src || seenIds.has(src.id)) continue;
      seenIds.add(src.id);
      normalized.push(src);
    }
    if (normalized.length === 0) {
      return createDefaultSources();
    }
    return normalized;
  }

  function validateSourceInput(input) {
    const type = input?.type;
    if (!SOURCE_TYPES[type]) {
      return { ok: false, error: "Choose a valid source type." };
    }

    const name = String(input?.name || "").trim();
    if (!name) {
      return { ok: false, error: "Enter a name for this sound source." };
    }

    const rawConfig = input?.config || {};

    if (type === "freesound") {
      const baseUrl = String(rawConfig.baseUrl || "https://freesound.org").trim();
      if (!isHttpUrl(baseUrl)) {
        return { ok: false, error: "Freesound base URL must be a valid http(s) URL." };
      }
      const maxDuration = Number(rawConfig.maxDuration ?? 3.5);
      if (!Number.isFinite(maxDuration) || maxDuration < 0.5 || maxDuration > 15) {
        return { ok: false, error: "Max duration must be between 0.5 and 15 seconds." };
      }
      return {
        ok: true,
        source: {
          type,
          name,
          config: normalizeConfig(type, rawConfig),
        },
      };
    }

    if (type === "url-template") {
      const template = String(rawConfig.urlTemplate || "").trim();
      if (!template) {
        return { ok: false, error: "Enter an audio URL template." };
      }
      const testUrl = template
        .replace(/\{word\}/gi, "ring")
        .replace(/\{sound\}/gi, "ring")
        .replace(/\{query\}/gi, "ring");
      if (!isHttpUrl(testUrl)) {
        return {
          ok: false,
          error: "URL template must start with http:// or https:// and form a valid URL.",
        };
      }
      if (!/\{(word|sound|query)\}/i.test(template)) {
        return {
          ok: false,
          error: "Include at least one placeholder: {word}, {sound}, or {query}.",
        };
      }
      const maxDuration = Number(rawConfig.maxDuration ?? 5);
      if (!Number.isFinite(maxDuration) || maxDuration < 0.5 || maxDuration > 15) {
        return { ok: false, error: "Max duration must be between 0.5 and 15 seconds." };
      }
      return {
        ok: true,
        source: {
          type,
          name,
          config: normalizeConfig(type, rawConfig),
        },
      };
    }

    if (type === "json-map") {
      const mode = rawConfig.mode === "url" ? "url" : "inline";
      const maxDuration = Number(rawConfig.maxDuration ?? 5);
      if (!Number.isFinite(maxDuration) || maxDuration < 0.5 || maxDuration > 15) {
        return { ok: false, error: "Max duration must be between 0.5 and 15 seconds." };
      }

      if (mode === "url") {
        const manifestUrl = String(rawConfig.manifestUrl || "").trim();
        if (!isHttpUrl(manifestUrl)) {
          return { ok: false, error: "Enter a valid http(s) URL for the JSON manifest." };
        }
        return {
          ok: true,
          source: {
            type,
            name,
            config: normalizeConfig(type, { mode, manifestUrl, entries: {}, maxDuration }),
          },
        };
      }

      let parsedEntries = rawConfig.entries;
      if (typeof rawConfig.entriesJson === "string") {
        try {
          parsedEntries = JSON.parse(rawConfig.entriesJson);
        } catch {
          return {
            ok: false,
            error: 'Invalid JSON. Example: {"ring": "https://example.com/ring.mp3"}',
          };
        }
      }

      if (!parsedEntries || typeof parsedEntries !== "object" || Array.isArray(parsedEntries)) {
        return {
          ok: false,
          error: 'Sound map must be a JSON object mapping words to URLs.',
        };
      }

      const normalizedEntries = normalizeEntriesMap(parsedEntries);
      const rawCount = Object.keys(parsedEntries).length;
      const validCount = Object.keys(normalizedEntries).length;
      if (validCount === 0) {
        return {
          ok: false,
          error: "Add at least one valid word → http(s) audio URL entry.",
        };
      }
      if (validCount < rawCount) {
        return {
          ok: false,
          error: "Every entry value must be a valid http:// or https:// audio URL.",
        };
      }

      return {
        ok: true,
        source: {
          type,
          name,
          config: normalizeConfig(type, {
            mode: "inline",
            manifestUrl: "",
            entries: normalizedEntries,
            maxDuration,
          }),
        },
      };
    }

    return {
      ok: true,
      source: {
        type: "builtin-synth",
        name,
        config: {},
      },
    };
  }

  function createSource({ id, type, name, enabled = true, builtIn = false, config = {} }) {
    return normalizeSource({
      id: id || generateId(),
      type,
      name,
      enabled,
      builtIn,
      config,
      createdAt: Date.now(),
    });
  }

  function getQueryWord(word) {
    const clean = String(word || "").trim().toLowerCase();
    return WORD_QUERY_ALIASES[clean] || clean;
  }

  function formatSourceSummary(source) {
    if (!source) return "";
    if (source.type === "builtin-synth") {
      return "Offline Web Audio API synthesizer";
    }
    if (source.type === "freesound") {
      const cfg = source.config || {};
      const parts = [cfg.baseUrl || "https://freesound.org"];
      parts.push(cfg.apiKey ? "API v2" : "Public search");
      parts.push(`sort: ${cfg.sort || "relevance"}`);
      parts.push(`≤${cfg.maxDuration || 3.5}s`);
      if (cfg.querySuffix) parts.push(`+${cfg.querySuffix}`);
      return parts.join(" • ");
    }
    if (source.type === "url-template") {
      return source.config?.urlTemplate || "";
    }
    if (source.type === "json-map") {
      const cfg = source.config || {};
      if (cfg.mode === "url") {
        return cfg.manifestUrl || "Remote JSON map";
      }
      const count = Object.keys(cfg.entries || {}).length;
      return `${count} mapped ${count === 1 ? "word" : "words"}`;
    }
    return "";
  }

  function collectInlineWords(sources) {
    const words = new Set();
    if (!Array.isArray(sources)) return [];
    for (const src of sources) {
      if (!src || src.enabled === false) continue;
      if (src.type === "json-map" && src.config?.mode === "inline") {
        for (const key of Object.keys(src.config.entries || {})) {
          if (key) words.add(key.toLowerCase());
        }
      }
    }
    return Array.from(words);
  }

  return {
    SOURCE_TYPES,
    FREESOUND_SORTS,
    WORD_QUERY_ALIASES,
    createDefaultSources,
    normalizeSource,
    normalizeSources,
    validateSourceInput,
    createSource,
    getQueryWord,
    formatSourceSummary,
    collectInlineWords,
    isHttpUrl,
  };
})();

if (typeof globalThis !== "undefined") {
  globalThis.FireffectSoundSources = FireffectSoundSources;
}
