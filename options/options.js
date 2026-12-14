/**
 * Options page — manage allowlisted static addresses and regex patterns.
 */

const form = document.getElementById("add-form");
const typeSelect = document.getElementById("site-type");
const patternInput = document.getElementById("site-pattern");
const formHint = document.getElementById("form-hint");
const formError = document.getElementById("form-error");
const siteList = document.getElementById("site-list");
const siteCount = document.getElementById("site-count");
const emptyState = document.getElementById("empty-state");

const HINTS = {
  static:
    'Static examples: <code>example.com</code>, <code>example.com/docs</code>, <code>https://example.com/app</code>',
  regex:
    'Regex examples: <code>^https://([^/]+\\.)?example\\.com/</code>, <code>https://app\\.example\\.com/.*</code>',
};

let sites = [];

function showError(message) {
  formError.hidden = !message;
  formError.textContent = message || "";
}

function updateHint() {
  formHint.innerHTML = HINTS[typeSelect.value] || HINTS.static;
  patternInput.placeholder =
    typeSelect.value === "regex" ? "^https://example\\.com/.*" : "example.com";
}

function render() {
  siteList.replaceChildren();
  siteCount.textContent = String(sites.length);
  emptyState.hidden = sites.length > 0;

  for (const site of sites) {
    const li = document.createElement("li");
    li.className = "site-item";

    const badge = document.createElement("span");
    badge.className = `badge ${site.type === "regex" ? "regex" : ""}`;
    badge.textContent = site.type === "regex" ? "Regex" : "Static";

    const pattern = document.createElement("span");
    pattern.className = "pattern";
    pattern.textContent = site.pattern;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn danger";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => removeSite(site.id));

    li.append(badge, pattern, removeBtn);
    siteList.appendChild(li);
  }
}

async function loadSites() {
  const response = await browser.runtime.sendMessage({ type: "get-sites" });
  sites = Array.isArray(response?.sites) ? response.sites : [];
  render();
}

async function persistSites(nextSites) {
  sites = nextSites;
  await browser.runtime.sendMessage({ type: "save-sites", sites });
  render();
}

async function removeSite(id) {
  await persistSites(sites.filter((site) => site.id !== id));
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showError("");

  const type = typeSelect.value === "regex" ? "regex" : "static";
  const validation = FireffectSites.validateSiteInput(type, patternInput.value);
  if (!validation.ok) {
    showError(validation.error);
    return;
  }

  const duplicate = sites.some(
    (site) => site.type === type && site.pattern === validation.pattern
  );
  if (duplicate) {
    showError("That address is already in the list.");
    return;
  }

  const site = FireffectSites.createSite({
    type,
    pattern: validation.pattern,
  });

  await persistSites([site, ...sites]);
  patternInput.value = "";
  patternInput.focus();
});

typeSelect.addEventListener("change", () => {
  showError("");
  updateHint();
});

updateHint();
loadSites();
