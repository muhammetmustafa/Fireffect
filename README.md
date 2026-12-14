# Fireffect

A Manifest V3 Firefox extension that runs **only on websites you manually allowlist**.

On allowed pages it:

1. Scans for sound-effect words (`ring`, `ding`, `ouchh`, `boom`, …)
2. Marks each match with a sound icon
3. Plays a matching synthesized SFX when you hover the word

Addresses can be:

- **Static** — host (`example.com`), host + path (`example.com/docs`), or URL prefix (`https://example.com/app`)
- **Regex** — full JavaScript regular expression tested against the page URL

## Load in Firefox (temporary)

1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on…**
3. Select `manifest.json` in this folder
4. Open the extension **Settings** (or popup → **Manage sites**) and add a site
5. Visit an allowed page — sound words get icons; hover to hear them
6. Optional: open the popup to apply a page-wide visual filter

Temporary add-ons are removed when Firefox restarts. Reload from the same debugging page after code changes.

## Project layout

```
Fireffect/
├── manifest.json
├── background.js              # Allowlist gate + script injection
├── shared/
│   └── sites.js               # Static / regex matching helpers
├── options/
│   ├── options.html           # Settings: add/remove sites
│   ├── options.css
│   └── options.js
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── content/
│   ├── sound-engine.js        # Web Audio SFX for matched words
│   ├── scanner.js             # Finds words, marks them, plays on hover
│   ├── content.js             # Visual effects + wiring
│   └── content.css
└── icons/
```

## Permissions

- `storage` — remember allowlist, effect, and intensity
- `tabs` — detect navigations to allowlisted URLs
- `scripting` — inject the content script only when a page matches
- `host_permissions` (`http://*/*`, `https://*/*`) — required so you can allowlist any site; the allowlist is still the real gate

## Package for distribution

```bash
npm install -g web-ext
web-ext build
```

For AMO submission, change `browser_specific_settings.gecko.id` in `manifest.json` to your own ID.

## Notes

- Restricted pages (`about:*`, AMO, etc.) cannot be scripted.
- Firefox 109+ is required (MV3).
