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

## Personal signed build (unlisted)

Mozilla-signed for your own Firefox installs — not listed on the public store.

1. Create API keys: https://addons.mozilla.org/developers/addon/api/key/
2. Copy `.env.example` → `.env` and paste `WEB_EXT_API_KEY` / `WEB_EXT_API_SECRET`
3. Run:

```bash
npm install
.\sign.ps1
```

Signed `.xpi` lands in `release/`. Install by opening that file in Firefox.

Extension id: `fireffect@personal` (do not change after the first successful sign).

## Notes

- Restricted pages (`about:*`, AMO, etc.) cannot be scripted.
- Firefox 109+ is required (MV3).
