/**
 * Options page — ship part visualisation settings and live 3D preview.
 */
(() => {
  const enabledInput = document.getElementById("ship-enabled");
  const testInput = document.getElementById("ship-test");
  const previewStatus = document.getElementById("ship-preview");
  const canvas = document.getElementById("ship-preview-canvas");

  let preview = null;
  let settings = FireffectShipParts.normalizeSettings(null);

  function currentPart() {
    const matches = FireffectShipParts.findShipMatches(testInput.value);
    return matches[0]?.part || FireffectShipParts.lookup(testInput.value.trim());
  }

  function renderPreview() {
    const part = currentPart();
    if (!part) {
      previewStatus.textContent = "No ship part recognized.";
      preview?.setPart("hull");
      return;
    }
    previewStatus.textContent = `${part.name} — ${part.description}`;
    preview?.setPart(part.id);
  }

  function render() {
    enabledInput.checked = settings.enabled;
    renderPreview();
  }

  async function load() {
    const config = await browser.runtime.sendMessage({ type: "get-ship-part-config" });
    settings = FireffectShipParts.normalizeSettings(config?.settings);
    render();
  }

  async function save() {
    await browser.runtime.sendMessage({
      type: "save-ship-part-settings",
      settings: { enabled: enabledInput.checked },
    });
    await load();
  }

  preview = FireffectShipViewer.mountPreview(canvas, "foredeck");
  enabledInput.addEventListener("change", save);
  testInput.addEventListener("input", renderPreview);
  render();
  load();
})();
