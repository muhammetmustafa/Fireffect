/**
 * Shared allowlist matching for static addresses and regular expressions.
 * Loaded by background, options, and popup.
 */

const FireffectSites = (() => {
  function normalizePattern(pattern) {
    return String(pattern || "").trim();
  }

  function isValidRegex(pattern) {
    try {
      new RegExp(pattern);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Static rules:
   * - host only: example.com  → hostname match (incl. subdomains)
   * - host + path: example.com/docs → host match and pathname prefix
   * - full URL: https://example.com/app → URL prefix match
   */
  function matchesStatic(urlString, pattern) {
    const trimmed = normalizePattern(pattern);
    if (!trimmed) return false;

    let url;
    try {
      url = new URL(urlString);
    } catch {
      return false;
    }

    if (!trimmed.includes("://")) {
      const slash = trimmed.indexOf("/");
      const hostPart = (slash === -1 ? trimmed : trimmed.slice(0, slash)).toLowerCase();
      const pathPart = slash === -1 ? "" : trimmed.slice(slash);
      const host = url.hostname.toLowerCase();

      const hostOk = host === hostPart || host.endsWith(`.${hostPart}`);
      if (!hostOk) return false;
      if (!pathPart || pathPart === "/") return true;
      return url.pathname === pathPart || url.pathname.startsWith(`${pathPart}/`) || url.pathname.startsWith(pathPart);
    }

    const normalizedUrl = urlString;
    const normalizedPattern = trimmed;
    if (normalizedUrl === normalizedPattern) return true;
    if (normalizedUrl.startsWith(normalizedPattern)) return true;

    const noTrailUrl = normalizedUrl.replace(/\/$/, "");
    const noTrailPattern = normalizedPattern.replace(/\/$/, "");
    return noTrailUrl === noTrailPattern || noTrailUrl.startsWith(`${noTrailPattern}/`);
  }

  function matchesRegex(urlString, pattern) {
    const trimmed = normalizePattern(pattern);
    if (!trimmed || !isValidRegex(trimmed)) return false;
    return new RegExp(trimmed).test(urlString);
  }

  function siteMatches(urlString, site) {
    if (!site || site.enabled === false) return false;
    if (site.type === "regex") return matchesRegex(urlString, site.pattern);
    return matchesStatic(urlString, site.pattern);
  }

  function urlAllowed(urlString, sites) {
    if (!urlString || !Array.isArray(sites) || sites.length === 0) return false;
    return sites.some((site) => siteMatches(urlString, site));
  }

  function createSite({ type, pattern, enabled = true }) {
    return {
      id: crypto.randomUUID(),
      type: type === "regex" ? "regex" : "static",
      pattern: normalizePattern(pattern),
      enabled: enabled !== false,
      createdAt: Date.now(),
    };
  }

  function validateSiteInput(type, pattern) {
    const trimmed = normalizePattern(pattern);
    if (!trimmed) {
      return { ok: false, error: "Enter an address or pattern." };
    }
    if (type === "regex" && !isValidRegex(trimmed)) {
      return { ok: false, error: "Invalid regular expression." };
    }
    if (type !== "regex" && trimmed.includes("://")) {
      try {
        new URL(trimmed);
      } catch {
        return { ok: false, error: "Invalid URL. Use a host like example.com or a full URL." };
      }
    }
    return { ok: true, pattern: trimmed };
  }

  return {
    isValidRegex,
    matchesStatic,
    matchesRegex,
    siteMatches,
    urlAllowed,
    createSite,
    validateSiteInput,
    normalizePattern,
  };
})();

if (typeof globalThis !== "undefined") {
  globalThis.FireffectSites = FireffectSites;
}
