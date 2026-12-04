---
name: store-screenshots
description: Turns raw app screenshots into App Store (6.9", 1320 × 2868) and Google Play (1080 × 1920) listing images with a flat background, a short two-line headline, a subtitle and the screenshot inside a minimal phone frame. Use when the user wants store screenshots, App Store or Play Store images, or marketing screenshots for a mobile app.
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
   muted text colour for the subtitle (fallbacks `#15191e` and `#5c636d`). Check the contrast
   against the background.
4. **Status bar colour**: dark (`#15191e`) for apps with a light top bar, white for a dark one.
5. **Copy**: one headline per screenshot, two short lines (about 20 characters each), plus an
   optional subtitle of one line. Draft them from what each screen shows and the app's real
   features, in the language of the store listing, and let the user edit them. Don't claim
   what the app doesn't do. On Google Play, don't mention iPhone or iOS.
6. **Stores**: App Store, Google Play or both.

## 2. Screenshots

Ask for the raw screenshots (no frame) and put them in one folder. Portrait phone screenshots of
any size work; they are scaled to the screen width.

- If they have **no status bar** (web builds, cropped captures), use `"statusBar": "draw"`
  (default): the script draws 9:41, signal, Wi-Fi and battery above the screenshot.
- If they **already include the device status bar** (simulator, emulator, device), use
  `"statusBar": "keep"`: the screenshot starts at the top and only the camera cut-out is drawn.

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
  ]
}
```

- Paths are relative to the config file. `input` holds the raw screenshots, `output` gets an
  `appstore/` and a `play/` folder.
- `file` is the output name (number them in store order); `screenshot` is the input name and
  defaults to `file`.
- `title` uses `\n` for the line break (one or two lines). Lines too wide for the canvas are
  shrunk automatically, but short copy reads better.
- `appstore` / `play` override `title`, `subtitle`, `screenshot` or `statusBar` for one store,
  or are `false` to skip that store.
- Optional style keys: `titleSize` (92) and `subtitleSize` (45), in pixels of the 1320 px
  canvas; `frameColor`, `frameRimColor`, `frameInnerColor` for the phone body.

## 4. Generate and check

Install the dependency once, inside this skill's folder:

```bash
npm install --prefix <path-to-this-skill>
```

Then:

```bash
node <path-to-this-skill>/scripts/frame.mjs <config.json>
node <path-to-this-skill>/scripts/frame.mjs <config.json> --only play          # one store
node <path-to-this-skill>/scripts/frame.mjs <config.json> --only 1-home.png    # one image
node <path-to-this-skill>/scripts/frame.mjs <config.json> --out /tmp/preview   # elsewhere
```

Open every result and show it to the user before they upload: headline not cramped, the
screenshot sitting right under the status bar, no stray bands at the top or bottom of the screen.

## Output and store rules (checked December 2026)

- **App Store**: 1320 × 2868 (6.9" iPhone), with the Dynamic Island. Up to 10 per localisation.
  Screenshots of a version already live can't be changed; they go out with the next version.
- **Google Play**: 1080 × 1920 (9:16), with a punch-hole camera instead of the Dynamic Island
  (Play doesn't want other platforms' devices). The phone is cropped at the bottom so the screen
  stays readable at this ratio. Play accepts 2–8 phone screenshots, PNG or JPEG up to 8 MB, each
  side 320–3840 px, long side at most twice the short side; at least 4 at 9:16 and 1080 px or
  more are needed for the large-format recommendations.
- Both are written as 24-bit RGB PNG, with no alpha channel (neither store accepts transparency).
