/**
 * Options page — footnote finder settings and live preview.
 */
(() => {
  const enabledInput = document.getElementById("footnote-enabled");
  const testInput = document.getElementById("footnote-test");
  const preview = document.getElementById("footnote-preview");

  let settings = FireffectFootnotes.normalizeSettings(null);

  function renderPreview() {
    const blocks = testInput.value
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    const { notes } = FireffectFootnotes.analyzePage(blocks);
    const ids = Object.keys(notes);
    preview.className = "status";
    if (!ids.length) {
      preview.textContent = "No paired footnotes recognized.";
      return;
    }
    preview.classList.add("ok");
    preview.textContent = ids
      .map((id) => `[${id}] ${notes[id].body}`)
      .join(" · ");
  }

  function render() {
    enabledInput.checked = settings.enabled;
    renderPreview();
  }

  async function load() {
    const config = await browser.runtime.sendMessage({ type: "get-footnote-config" });
    settings = FireffectFootnotes.normalizeSettings(config?.settings);
    render();
  }

  async function save() {
    await browser.runtime.sendMessage({
      type: "save-footnote-settings",
      settings: { enabled: enabledInput.checked },
    });
    await load();
  }

  enabledInput.addEventListener("change", save);
  testInput.addEventListener("input", renderPreview);
  render();
  load();
})();
