# Fireffect

A Manifest V3 Firefox extension that runs **only on websites you manually allowlist**.

On allowed pages it:

1. Scans for sound-effect words (`ring`, `ding`, `ouchh`, `boom`, …)
2. Marks each match with a sound icon
3. Plays a matching SFX when you hover the word (from configured sound sources)

Addresses can be:

- **Static** — host (`example.com`), host + path (`example.com/docs`), or URL prefix (`https://example.com/app`)
- **Regex** — full JavaScript regular expression tested against the page URL

Sound sources (Settings) can be:

- **Freesound** — search and stream Creative Commons previews from [freesound.org](https://freesound.org/) (default, no API key required)
- **URL template** — any `https://…/{word}.mp3`-style audio endpoint
- **JSON map** — map specific words to audio URLs (inline or remote)
- **Built-in synthesizer** — offline Web Audio fallback

Sources are tried in priority order; the popup can pin a preferred source.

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
│   ├── sites.js               # Static / regex matching helpers
│   ├── sound-sources.js       # Sound source schema + validation
│   └── sound-resolver.js      # Background Freesound / remote audio fetch
├── options/
│   ├── options.html           # Settings: sites + sound sources
│   ├── options.css
│   └── options.js
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── content/
│   ├── sound-engine.js        # Playback (remote audio + Web Audio synth)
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
