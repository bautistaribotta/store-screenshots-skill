# store-screenshots-skill

[Leer en español](README.es.md)

An agent skill that turns raw app screenshots into ready-to-upload **App Store** and **Google
Play** listing images: a flat background, a short two-line headline, a subtitle and your real
screenshot inside a clean, minimal phone frame.

![App Store example](docs/preview-appstore.png)

![Google Play example](docs/preview-play.png)

![Google Play feature graphic example](example/output/play/feature-graphic.png)

*Example: [GestoApp](https://gestoapp-gestograma-digital.github.io/gestoapp/), a gestational
age calculator for obstetrics (in Spanish). The source screenshots and config are in
[`example/`](example).*

## What it does

- **App Store**: 1320 × 2868 (6.9" iPhone), with the Dynamic Island and an iOS status bar.
- **Google Play**: 1080 × 1920 (9:16, the size Play needs for its large-format
  recommendations), with a punch-hole camera instead of an iPhone look.
- **Google Play feature graphic**: 1024 × 500, the banner Play requires to publish, with the
  same style.
- **Several languages** from one config, with the copy and, if you have them, the screenshots
  of each language. It can write fastlane's folders (`fastlane deliver` / `fastlane supply`)
  so the images upload from the command line.
- Writes 24-bit PNGs with no alpha channel, which both stores accept.
- Draws the status bar (9:41, signal, Wi-Fi, battery) for screenshots that don't have one, such
  as web builds, or keeps the one your screenshots already have.
- Shrinks a headline that doesn't fit instead of cutting it, and says so.
- Checks the config before drawing anything: missing titles or screenshots, typos in keys,
  text contrast, a status bar that can't be read, screenshots too small or the wrong shape,
  and the stores' limits. `--check` runs only that.

The frame, shadow and layout are fixed. **Fonts, colours and copy are yours**: the skill tells
the agent to recommend them (your app's own font and palette, or Geist and a light grey) and
always ask you before generating anything.

## Install

You need Node.js 18 or newer.

With [Claude Code](https://claude.com/claude-code), copy the skill into your skills folder,
either for every project or just one:

```bash
git clone https://github.com/bautistaribotta/store-screenshots-skill.git
cp -r store-screenshots-skill/skills/store-screenshots ~/.claude/skills/        # every project
cp -r store-screenshots-skill/skills/store-screenshots <your-app>/.claude/skills/ # one project
npm install --prefix ~/.claude/skills/store-screenshots   # or the project copy
```

Other agents that read `SKILL.md` files can use the same folder.

## Use

Ask your agent something like *"make the App Store and Play Store screenshots for my app"* and
give it the raw screenshots. It will ask you about fonts, colours, headlines and stores, write
a config and generate the images.

You can also run it yourself:

```bash
node skills/store-screenshots/scripts/frame.mjs example/config.json --check
node skills/store-screenshots/scripts/frame.mjs example/config.json
node skills/store-screenshots/scripts/frame.mjs example/config.json --only play
node skills/store-screenshots/scripts/frame.mjs example/config.json --only 1-quick-calc.png --out /tmp/preview
```

The config format is described in [`SKILL.md`](skills/store-screenshots/SKILL.md). A minimal one:

```json
{
  "input": "screenshots",
  "output": "store-screenshots",
  "style": {
    "background": "#eceff3",
    "titleColor": "#15191e",
    "subtitleColor": "#5c636d",
    "titleFont": "fonts/Inter-Bold.ttf",
    "subtitleFont": "fonts/Inter-Regular.ttf"
  },
  "screenshots": [
    { "file": "1-home.png", "title": "Plan your week\nin one minute", "subtitle": "No account needed." }
  ]
}
```

## Layout

```
skills/store-screenshots/
  SKILL.md          instructions for the agent
  scripts/frame.mjs the renderer (@napi-rs/canvas)
  fonts/            Geist, the recommended fallback font (SIL Open Font License)
example/            GestoApp screenshots, config and output
docs/               the previews above
```

## License

Code under the [MIT License](LICENSE). The bundled Geist font is © The Geist Project Authors,
under the [SIL Open Font License 1.1](skills/store-screenshots/fonts/OFL.txt). The example
screenshots belong to GestoApp and are included only as a demo.
