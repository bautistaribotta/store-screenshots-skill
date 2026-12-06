---
name: store-screenshots
description: Turns raw app screenshots into App Store (6.9", 1320 × 2868) and Google Play (1080 × 1920) listing images with a flat background, a short two-line headline, a subtitle and the screenshot inside a minimal phone frame, plus the Google Play feature graphic (1024 × 500). Handles several languages and can write fastlane's folder layout for upload. Use when the user wants store screenshots, App Store or Play Store images, a Play feature graphic, or marketing screenshots for a mobile app.
---

# Store screenshots

`scripts/frame.mjs` draws every image with `@napi-rs/canvas` from a JSON config. The layout
(phone frame, shadow, status bar, text positions) is fixed and tuned; **the look that depends on
the app — fonts, colours and words — is always the user's choice.**

## 1. Ask before you build (always)

Never pick fonts, colours or copy on your own, even when a default exists or a config is already
there. Ask the user every time, with your recommendation first, and wait for the answer (use the
question tool if you have one). When regenerating with an existing config, show its current
values and ask whether to keep them.

Ask about:

1. **Title font** and **subtitle font**. Look in the project for the font the app itself uses
   (font files, `expo-google-fonts`, CSS `@font-face`, theme files) and recommend it, so the
   store images feel like the app. If there is none, recommend **Geist** (bundled in
   `fonts/`, Bold for the title, Regular for the subtitle). Any `.ttf` or `.otf` path works.
2. **Background colour.** Recommend a light neutral taken from the app's palette (for example
   its grouped or secondary background); the fallback recommendation is `#eceff3`.
3. **Title and subtitle colours.** Recommend the app's main text colour for the title and its
   muted text colour for the subtitle (fallbacks `#15191e` and `#5c636d`). The script reports
   the contrast; keep both at 4.5:1 or more against the background.
4. **Status bar colour**: dark (`#15191e`) for apps with a light top bar, white for a dark one.
5. **Copy**: one headline per screenshot, two short lines (about 20 characters each), plus an
   optional subtitle of one line. Draft them from what each screen shows and the app's real
   features, in the language of the store listing, and let the user edit them. Don't claim
   what the app doesn't do. On Google Play, don't mention iPhone or iOS.
6. **Stores**: App Store, Google Play or both.
7. **Languages**: which store listings to make. For each one, the code each store uses (see
   [Locales](#locales)) and the copy in that language. Ask whether they have screenshots of
   the app running in each language; if not, the same screenshots are reused (say so).
8. **Feature graphic** (when Google Play is included): Play requires it to publish. Propose a
   headline (it can be the first screenshot's), an optional subtitle, and whether to show a
   screenshot on the right or only the text, centred.
9. **Output**: plain folders, or fastlane's layout (`"layout": "fastlane"`) if the project uses
   fastlane (a `fastlane/` folder or a `Fastfile`) or the user wants to upload from the command
   line.

## 2. Screenshots

Ask for the raw screenshots (no frame) and put them in one folder. Portrait phone screenshots of
any size work; they are scaled to the screen width.

- If they have **no status bar** (web builds, cropped captures), use `"statusBar": "draw"`
  (default): the script draws 9:41, signal, Wi-Fi and battery above the screenshot.
- If they **already include the device status bar** (simulator, emulator, device), use
  `"statusBar": "keep"`: the screenshot starts at the top and only the camera cut-out is drawn.
- **Per language**: put each language's screenshots in a subfolder named after its key in
  `locales` (`screenshots/en/1-home.png`). A screenshot missing there is taken from the main
  folder, with a warning.

Use demo data, never real personal data.

## 3. Config

```json
{
  "input": "screenshots",
  "output": "store-screenshots",
  "stores": ["appstore", "play"],
  "style": {
    "background": "#eceff3",
    "titleColor": "#15191e",
    "subtitleColor": "#5c636d",
    "titleFont": "fonts/MyApp-Bold.ttf",
    "subtitleFont": "fonts/MyApp-Regular.ttf",
    "statusBarFont": "fonts/MyApp-SemiBold.ttf",
    "statusBarColor": "#15191e"
  },
  "screenshots": [
    {
      "file": "1-home.png",
      "screenshot": "home.png",
      "title": "Plan your week\nin one minute",
      "subtitle": "Everything you need, without an account.",
      "statusBar": "draw",
      "play": { "subtitle": "Everything stays on your phone." }
    }
  ],
  "featureGraphic": {
    "title": "Plan your week\nin one minute",
    "subtitle": "No account needed.",
    "screenshot": "home.png"
  }
}
```

- Paths are relative to the config file. `input` holds the raw screenshots, `output` gets an
  `appstore/` and a `play/` folder.
- `file` is the output name, a `.png` (number them in store order); `screenshot` is the input
  name and defaults to `file`.
- `title` uses `\n` for the line break (one or two lines). Lines too wide for the canvas are
  shrunk automatically, with a warning below 90%; shorten the copy rather than accept it.
- `appstore` / `play` override `title`, `subtitle`, `screenshot` or `statusBar` for one store,
  or are `false` to skip that store.
- `featureGraphic` (Play only) takes `title`, `subtitle`, `screenshot` and `statusBar`. Without
  `screenshot` the text is centred on the background. It is written as
  `play/feature-graphic.png`.
- Colours are hex (`#rrggbb` or `#rgb`). Optional style keys: `titleSize` (92) and
  `subtitleSize` (45), in pixels of the 1320 px canvas; `frameColor`, `frameRimColor`,
  `frameInnerColor` for the phone body.

### Locales

With `locales`, every image is made once per language, and any `title` or `subtitle` (in a
screenshot, a store override or the feature graphic) can be an object with one text per locale:

```json
{
  "output": "fastlane",
  "layout": "fastlane",
  "locales": {
    "es": { "appstore": "es-MX", "play": "es-419" },
    "en": "en-US"
  },
  "screenshots": [
    {
      "file": "1-home.png",
      "title": { "es": "Tu semana\nen un minuto", "en": "Plan your week\nin one minute" }
    }
  ]
}
```

- The keys (`es`, `en`) are yours: they name the texts, the screenshot subfolders and the
  output folders. The value is the code each store uses, the same for both (`"en-US"`) or one
  per store. `["en-US", "es-ES"]` is short for keys that already are the store codes.
- The stores' codes differ: Latin American Spanish is `es-MX` on the App Store and `es-419` on
  Google Play; Apple uses `zh-Hans` / `zh-Hant`, Play uses `zh-CN` / `zh-TW`. Check the code in
  App Store Connect and in the Play Console before generating.
- A plain string is used for every locale (fine for a brand name, otherwise a mistake).

### Output layout

- `"layout": "folders"` (default): `<output>/appstore/` and `<output>/play/`, or
  `<output>/<locale>/appstore/` and so on with `locales`.
- `"layout": "fastlane"` (needs `locales`; set `output` to the project's `fastlane` folder):
  - App Store: `<output>/screenshots/<appstore code>/<file>`, which `fastlane deliver` uploads
    (it detects the 6.9" size from the resolution; use a recent fastlane).
  - Google Play: `<output>/metadata/android/<play code>/images/phoneScreenshots/<file>` and
    `.../images/featureGraphic.png`, which `fastlane supply` uploads.
  - Both upload screenshots in file-name order, hence the numbered names.

## 4. Generate and check

Install the dependency once, inside this skill's folder:

```bash
npm install --prefix <path-to-this-skill>
```

Validate first: `--check` reports every problem at once and writes nothing.

```bash
node <path-to-this-skill>/scripts/frame.mjs <config.json> --check
node <path-to-this-skill>/scripts/frame.mjs <config.json>
node <path-to-this-skill>/scripts/frame.mjs <config.json> --only play          # one store
node <path-to-this-skill>/scripts/frame.mjs <config.json> --only en            # one locale
node <path-to-this-skill>/scripts/frame.mjs <config.json> --only 1-home.png    # one image
node <path-to-this-skill>/scripts/frame.mjs <config.json> --only feature-graphic
node <path-to-this-skill>/scripts/frame.mjs <config.json> --out /tmp/preview   # elsewhere
```

`--only` can be repeated and combined (`--only en --only play`).

**Errors** (exit code 1, nothing written) cover what would produce a wrong or rejected image:
missing titles or screenshots, titles of more than two lines, bad colours or fonts, more
screenshots than a store accepts, two locales mapped to one store code.

**Warnings** don't stop the run but each one needs an answer before the images go to the user:

- *Contrast* below 4.5:1 for a text, or below 3:1 for the drawn status bar against the top of
  the screenshot: propose another colour.
- *Title or subtitle shrunk*: propose shorter copy.
- *Screenshot shape or size* (landscape, tablet-shaped, small enough to look soft): ask for
  better captures.
- *Shared screenshots across locales*: confirm the user is fine with the UI in one language.
- *Unknown key*: usually a typo in the config; fix it.
- *No feature graphic* or *fewer than 4 Play screenshots*: offer to add them.

Then open every result and show it to the user before they upload: headline not cramped, the
screenshot sitting right under the status bar, no stray bands at the top or bottom of the screen.

## Output and store rules (checked December 2026)

- **App Store**: 1320 × 2868 (6.9" iPhone), with the Dynamic Island. Up to 10 per localisation.
  Screenshots of a version already live can't be changed; they go out with the next version.
- **Google Play**: 1080 × 1920 (9:16), with a punch-hole camera instead of the Dynamic Island
  (Play doesn't want other platforms' devices). The phone is cropped at the bottom so the screen
  stays readable at this ratio. Play accepts 2–8 phone screenshots, PNG or JPEG up to 8 MB, each
  side 320–3840 px, long side at most twice the short side; at least 4 at 9:16 and 1080 px or
  more are needed for the large-format recommendations.
- **Google Play feature graphic**: 1024 × 500, PNG or JPEG, required to publish. Play may crop
  its edges or cover the centre with a play button when there is a promo video, so keep the
  text short.
- All images are written as 24-bit RGB PNG, with no alpha channel (neither store accepts
  transparency).
