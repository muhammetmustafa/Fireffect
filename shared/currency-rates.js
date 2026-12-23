/**
 * Exchange rates from free, key-less APIs, cached in storage. Background only.
 */
(() => {
  const STORAGE_KEY = "currencyRates";
  const MAX_AGE_MS = 12 * 60 * 60 * 1000; // Both providers publish once a day.
  const RETRY_AFTER_MS = 5 * 60 * 1000;
  const TIMEOUT_MS = 10000;

  const parseCurrencyApi = (data) => ({ date: data?.date, rates: data?.usd });

  const PROVIDERS = [
    {
      name: "fawazahmed0/currency-api",
      url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json",
      parse: parseCurrencyApi,
    },
    {
      name: "fawazahmed0/currency-api",
      url: "https://latest.currency-api.pages.dev/v1/currencies/usd.min.json",
      parse: parseCurrencyApi,
    },
    {
      name: "ExchangeRate-API",
      url: "https://open.er-api.com/v6/latest/USD",
      parse: (data) => ({
        date: data?.time_last_update_unix
          ? new Date(data.time_last_update_unix * 1000).toISOString().slice(0, 10)
          : "",
        rates: data?.rates,
      }),
    },
  ];

  let inFlight = null;
  let lastFailure = 0;

  /** Keep only known currencies, as units per 1 USD. */
  function cleanRates(raw) {
    const upper = {};
    for (const [key, value] of Object.entries(raw || {})) upper[key.toUpperCase()] = value;
    const rates = {};
    for (const code of FireffectCurrencies.ALL_CODES) {
      if (Number.isFinite(upper[code]) && upper[code] > 0) rates[code] = upper[code];
    }
    return rates;
  }

  async function fetchRates() {
    let lastError = null;
    for (const provider of PROVIDERS) {
      try {
        const response = await fetch(provider.url, {
          signal: AbortSignal.timeout(TIMEOUT_MS),
          credentials: "omit",
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { date, rates: raw } = provider.parse(await response.json());
        const rates = cleanRates(raw);
        if (!rates.USD || !rates.EUR) throw new Error("Unexpected response");
        return { rates, date: date || "", source: provider.name, fetchedAt: Date.now() };
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error("No exchange-rate provider available");
  }

  /** Cached rates when fresh; otherwise refetch, falling back to the stale copy. */
  async function getRates({ force = false } = {}) {
    const stored = (await browser.storage.local.get(STORAGE_KEY))[STORAGE_KEY] || null;
    const fresh = stored && Date.now() - stored.fetchedAt < MAX_AGE_MS;
    if (fresh && !force) return { ...stored, error: null };
    if (!force && Date.now() - lastFailure < RETRY_AFTER_MS) {
      return { ...(stored || { rates: null }), error: "Exchange rates are unavailable right now." };
    }

    inFlight ??= fetchRates().finally(() => {
      inFlight = null;
    });
    try {
      const next = await inFlight;
      lastFailure = 0;
      await browser.storage.local.set({ [STORAGE_KEY]: next });
      return { ...next, error: null };
    } catch (err) {
      lastFailure = Date.now();
      return {
        ...(stored || { rates: null }),
        error: `Could not fetch exchange rates: ${err?.message || err}`,
      };
    }
  }

  globalThis.FireffectCurrencyRates = { getRates };
})();
