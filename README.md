# Fireffect

A Manifest V3 Firefox extension that runs **only on websites you manually allowlist**.

On allowed pages it:

1. Scans for sound-effect words (`ring`, `ding`, `ouchh`, `boom`, …)
2. Keeps a match only when the surrounding sentence uses it as a sound (`storage ring` stays unmarked)
3. Marks each sound match with a sound icon
4. Plays a matching SFX when you hover the word (from configured sound sources)
5. Finds prices (`1000usd`, `$1,234.56`, `1.234,56 €`, `¥3.5万`, `five hundred dollars`, `$10-20`, …) and shows them converted to your currency
6. Finds ship parts and sections (`foredeck`, `poop deck`, `crow's nest`, …), highlights them, and shows an offline 3D view on hover
7. Finds numbered footnotes (`[1]` in the text, `1. …` at the bottom) and shows the note in a popup on hover

Addresses can be:

- **Static** — host (`example.com`), host + path (`example.com/docs`), or URL prefix (`https://example.com/app`)
- **Regex** — full JavaScript regular expression tested against the page URL

Sound sources (Settings) can be:

- **Freesound** — search and stream Creative Commons previews from [freesound.org](https://freesound.org/) (default, no API key required)
- **URL template** — any `https://…/{word}.mp3`-style audio endpoint
- **JSON map** — map specific words to audio URLs (inline or remote)
- **Built-in synthesizer** — offline Web Audio fallback

Sources are tried in priority order; the popup can pin a preferred source.

## Currency conversion

Pick the target currency, and whether the result goes before or after the price, in **Settings → Currency conversion**.

- Rates are daily and need no API key: [fawazahmed0/currency-api](https://github.com/fawazahmed0/exchange-api), with [ExchangeRate-API](https://www.exchangerate-api.com) as backup. They are cached for 12 hours; page content is never sent anywhere.
- Shared symbols (`$`, `¥`, `kr`, `Rs`, …) are resolved from the currency the page declares, then the site's country domain, then the page language. Otherwise `$` is USD, `¥` is JPY and `kr` is SEK. Hover a converted amount to see what was assumed.
- Bare "pounds" is ignored because it is usually a weight.
- Written forms live in `MARKERS` in `shared/currencies.js`. Run `npm test` after changing them.

## Ship part visualisation

Pick this on or off in **Settings → Ship part visualisation**.

- Matching uses a built-in glossary in `shared/ship-parts.js`. Page text is never sent anywhere.
- Hover a highlighted word to see a 3D view of that part on a stylized ship. The matching part blinks between two reserved colors that are not used anywhere else on the model. Geometry is generated locally in `shared/ship-meshes.js`; no model files or network requests are used.
- Everyday senses of ambiguous words (`take a bow`, `hold the door`, `the boom echoed`) are left unmarked. Distinctive nautical terms and phrases are marked.
- Run `npm test` after changing the glossary or meshes.

## Footnote finder

Pick this on or off in **Settings → Footnote finder**.

- The scanner looks for references such as `[1]`, `【1】`, or a superscript number, then pairs them with notes at the bottom of the page (`1. …`, `[1] …`, `Note 1: …`). A note can continue across the following paragraphs until the backlink. A trailing `☜` is stripped when present, but it is not required.
- Hover a highlighted reference to read the note in a popup. The popup text uses the same font, size, and styling as the surrounding page. This is meant for novel pages where the original footnote links are missing or broken.
- Page text is never sent anywhere. Run `npm test` after changing the matcher in `shared/footnote-parser.js`.

## Sound-word sense

Ambiguous words such as `ring`, `click`, and `pop` are checked offline in `shared/sound-sense.js`. The classifier tokenizes the surrounding block, tags part of speech, and keeps the match only for a sound reading. Page text is never sent anywhere. Run `npm test` after changing the sense rules.

## Load in Firefox (temporary)

1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on…**
3. Select `manifest.json` in this folder
4. Open the extension **Settings** (or popup → **Manage sites**) and add a site
5. Visit an allowed page — sound words get icons; hover to hear them. Ship parts are highlighted; hover to see a 3D view. Footnote references such as `[1]` show the matching note on hover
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
│   ├── sound-resolver.js      # Background Freesound / remote audio fetch
│   ├── sound-sense.js         # Offline NLP: keep sound uses, skip object uses
│   ├── currencies.js          # Currency codes, symbols, names, formatting
│   ├── money-parser.js        # Finds amounts in text
│   ├── currency-rates.js      # Background exchange-rate fetch + cache
│   ├── ship-parts.js          # Ship-part glossary and matching
│   ├── ship-meshes.js         # Offline procedural 3D ship geometry
│   └── footnote-parser.js     # Footnote reference and note matching
├── options/
│   ├── options.html           # Settings: sites + sound sources
│   ├── options.css
│   ├── options.js
│   ├── currency-options.js
│   ├── ship-options.js
│   └── footnote-options.js
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── content/
│   ├── sound-engine.js        # Playback (remote audio + Web Audio synth)
│   ├── scanner.js             # Finds sound uses, marks them, plays on hover
│   ├── money-scanner.js       # Adds converted amounts next to prices
│   ├── ship-scanner.js        # Highlights ship parts and shows a hover preview
│   ├── ship-viewer.js         # Offline WebGL 3D preview
│   ├── footnote-scanner.js    # Pairs footnote references with notes and shows a hover popup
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
