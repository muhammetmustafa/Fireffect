/**
 * Options page — currency conversion settings and live preview.
 */
(() => {
  const enabledInput = document.getElementById("currency-enabled");
  const targetSelect = document.getElementById("currency-target");
  const positionSelect = document.getElementById("currency-position");
  const testInput = document.getElementById("currency-test");
  const refreshBtn = document.getElementById("currency-refresh");
  const preview = document.getElementById("currency-preview");
  const status = document.getElementById("currency-status");

  const { FIAT_CODES, CRYPTO_CODES, convert, formatMoney } = FireffectCurrencies;

  let config = { settings: FireffectCurrencies.normalizeSettings(null), rates: null };

  function addGroup(label, codes) {
    const names = new Intl.DisplayNames(undefined, { type: "currency", fallback: "none" });
    const group = document.createElement("optgroup");
    group.label = label;
    for (const code of codes) {
      let name;
      try {
        name = names.of(code);
      } catch {
        // Not a three-letter code.
      }
      const option = document.createElement("option");
      option.value = code;
      option.textContent = name && name !== code ? `${code} — ${name}` : code;
      group.appendChild(option);
    }
    targetSelect.appendChild(group);
  }

  function renderPreview() {
    const { settings, rates } = config;
    const matches = FireffectMoneyParser.parse(testInput.value, { lang: "en" });
    preview.className = "status";
    if (!matches.length) {
      preview.textContent = "No amounts recognized.";
      return;
    }
    preview.textContent = matches
      .map(({ values, code }) => {
        const from = `${values.map((v) => formatMoney(v, code)).join(" – ")} (${code})`;
        const converted = values.map((v) => convert(v, code, settings.target, rates));
        if (converted.includes(null)) return `${from}: no rate`;
        return `${from} ≈ ${converted.map((v) => formatMoney(v, settings.target)).join(" – ")}`;
      })
      .join("  ·  ");
  }

  function render() {
    const { settings, rates, date, source, error } = config;
    enabledInput.checked = settings.enabled;
    targetSelect.value = settings.target;
    positionSelect.value = settings.position;

    const parts = [];
    if (rates) parts.push(`Rates from ${date || "an unknown date"} via ${source}.`);
    else if (!settings.enabled) parts.push("Turn conversion on to load exchange rates.");
    if (error) parts.push(error);
    status.textContent = parts.join(" ");
    renderPreview();
  }

  async function load() {
    config = await browser.runtime.sendMessage({ type: "get-currency-config" });
    render();
  }

  async function save() {
    await browser.runtime.sendMessage({
      type: "save-currency-settings",
      settings: {
        enabled: enabledInput.checked,
        target: targetSelect.value,
        position: positionSelect.value,
      },
    });
    await load();
  }

  addGroup("Currencies", FIAT_CODES);
  addGroup("Crypto", CRYPTO_CODES);

  for (const input of [enabledInput, targetSelect, positionSelect]) {
    input.addEventListener("change", save);
  }
  testInput.addEventListener("input", renderPreview);
  refreshBtn.addEventListener("click", async () => {
    refreshBtn.disabled = true;
    status.textContent = "Refreshing rates…";
    try {
      config = await browser.runtime.sendMessage({ type: "refresh-currency-rates" });
      render();
    } finally {
      refreshBtn.disabled = false;
    }
  });

  render();
  load();
})();
