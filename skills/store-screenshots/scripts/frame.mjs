// Builds App Store and Google Play screenshots: a flat background, a short two-line title,
// an optional subtitle and the real app screenshot inside a minimal phone frame. Also builds the
// Google Play feature graphic (1024 × 500).
//
//   node frame.mjs <config.json>                      # everything
//   node frame.mjs <config.json> --check              # validate only, write nothing
//   node frame.mjs <config.json> --only play          # one store (appstore | play)
//   node frame.mjs <config.json> --only es-419        # one locale (a key of "locales")
//   node frame.mjs <config.json> --only 1-home.png    # one screenshot (feature-graphic.png too)
//   node frame.mjs <config.json> --out /tmp/preview   # write somewhere else
//
// --only can be repeated and combined. The config format is documented in ../SKILL.md. Every
// layout measure below is in pixels of the 1320 × 2868 App Store canvas; other sizes are scaled
// from the canvas width.

import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { Buffer } from 'node:buffer';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------------
// Defaults: the recommended style. The skill always confirms them with the user.
// ---------------------------------------------------------------------------

const DEFAULT_STYLE = {
  background: '#eceff3',
  titleColor: '#15191e',
  subtitleColor: '#5c636d',
  titleFont: join(SKILL_DIR, 'fonts/Geist-Bold.ttf'),
  subtitleFont: join(SKILL_DIR, 'fonts/Geist-Regular.ttf'),
  statusBarFont: join(SKILL_DIR, 'fonts/Geist-SemiBold.ttf'),
  titleSize: 92,
  subtitleSize: 45,
  statusBarColor: '#15191e', // use '#ffffff' for apps with a dark top bar
  frameColor: '#181b20',
  frameRimColor: '#3e4249',
  frameInnerColor: '#06090e',
};
const COLOR_KEYS = ['background', 'titleColor', 'subtitleColor', 'statusBarColor', 'frameColor', 'frameRimColor', 'frameInnerColor'];
const FONT_KEYS = ['titleFont', 'subtitleFont', 'statusBarFont'];

const BASE_WIDTH = 1320;
const LAYOUT = {
  titleFirstBaseline: 237,
  titleLineHeight: 111,
  subtitleBaseline: 452,
  textMaxWidth: 1160, // longer lines are shrunk to fit
  phone: { x: 176, y: 591, width: 968, height: 2154, radius: 140 },
  rim: 6, // light outer rim, then the body
  innerLine: 31, // thin dark line around the screen
  bezel: 32,
  screenRadius: 110,
  statusBarHeight: 126, // height of the drawn status bar, above the screenshot
  shadows: [
    { color: 'rgba(21, 25, 30, 0.20)', blur: 90, y: 32 },
    { color: 'rgba(21, 25, 30, 0.10)', blur: 18, y: 8 },
  ],
};
const SCREEN_WIDTH = LAYOUT.phone.width - 2 * LAYOUT.bezel; // 904

// Google Play feature graphic, in its own pixels. Text on the left, the top of a phone on the
// right, cropped by the bottom edge. Without a screenshot the text is centred.
const FEATURE = {
  width: 1024,
  height: 500,
  file: 'feature-graphic.png',
  margin: 72,
  titleSize: 58,
  titleLineHeight: 68,
  subtitleSize: 27,
  subtitleGap: 30,
  phone: { x: 640, y: 58, width: 312 },
  textGap: 52, // between the text column and the phone
};

export const STORES = {
  // App Store 6.9" (iPhone): the size App Store Connect asks for first.
  appstore: { width: 1320, height: 2868, folder: 'appstore', system: 'ios', min: 1, max: 10 },
  // Google Play phone, 9:16: the minimum for the large-format recommendations.
  play: { width: 1080, height: 1920, folder: 'play', system: 'android', min: 2, max: 8, recommended: 4 },
};

const KNOWN_KEYS = {
  config: ['$schema', 'input', 'output', 'layout', 'stores', 'locales', 'style', 'screenshots', 'featureGraphic'],
  item: ['file', 'screenshot', 'title', 'subtitle', 'statusBar', 'appstore', 'play'],
  override: ['screenshot', 'title', 'subtitle', 'statusBar'],
  feature: ['screenshot', 'title', 'subtitle', 'statusBar'],
  locale: ['appstore', 'play'],
};

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = { config: null, out: null, only: [], check: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') opts.out = argv[++i];
    else if (a === '--only') opts.only.push(argv[++i]);
    else if (a === '--check') opts.check = true;
    else if (a === '--help' || a === '-h') {
      console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 14).join('\n'));
      process.exit(0);
    } else if (!opts.config && !a.startsWith('--')) opts.config = a;
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!opts.config) {
    throw new Error('Usage: node frame.mjs <config.json> [--check] [--only <store|locale|file>] [--out <dir>]');
  }
  return opts;
}

// ---------------------------------------------------------------------------
// Colours and contrast
// ---------------------------------------------------------------------------

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function parseHex(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}
const rgbaOf = (hex, alpha) => `rgba(${parseHex(hex).join(', ')}, ${alpha})`;
const rgbOf = (rgb) => `rgb(${rgb.join(',')})`;

/** WCAG 2 contrast ratio between two [r, g, b] colours. */
function contrast(a, b) {
  const lum = (rgb) => {
    const [r, g, bl] = rgb.map((c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// ---------------------------------------------------------------------------
// Fonts and text
// ---------------------------------------------------------------------------

const fontCache = new Map();
function registerFont(path) {
  if (!fontCache.has(path)) {
    const family = `StoreFont${fontCache.size}`;
    GlobalFonts.registerFromPath(path, family);
    fontCache.set(path, family);
  }
  return fontCache.get(path);
}
const font = (family, size) => `${size}px "${family}"`;

/** Largest size, up to `size`, at which every line fits in `maxWidth`. Warns when it shrinks a lot. */
function fitSize(ctx, family, size, lines, maxWidth, warn, what) {
  ctx.font = font(family, size);
  const widths = lines.map((l) => ctx.measureText(l).width);
  const widest = Math.max(...widths);
  if (widest <= maxWidth) return size;
  const fitted = Math.floor((size * maxWidth) / widest);
  const line = lines[widths.indexOf(widest)];
  // A few percent is invisible; below 90% the text looks smaller than on the other images.
  if (fitted < size * 0.9) warn(`${what} shrunk to ${Math.round((fitted / size) * 100)}% to fit; shorten "${line}"`);
  return fitted;
}

/** Centred title and subtitle at the top of a store screenshot. */
function drawText(ctx, s, cx, style, title, subtitle, warn) {
  const lines = title.split('\n');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  const titleFamily = registerFont(style.titleFont);
  const titleSize = fitSize(ctx, titleFamily, style.titleSize * s, lines, LAYOUT.textMaxWidth * s, warn, 'title');
  ctx.font = font(titleFamily, titleSize);
  ctx.fillStyle = style.titleColor;
  lines.forEach((line, i) =>
    ctx.fillText(line, cx, (LAYOUT.titleFirstBaseline + i * LAYOUT.titleLineHeight) * s),
  );

  if (subtitle) {
    const subFamily = registerFont(style.subtitleFont);
    const subSize = fitSize(ctx, subFamily, style.subtitleSize * s, [subtitle], LAYOUT.textMaxWidth * s, warn, 'subtitle');
    ctx.font = font(subFamily, subSize);
    ctx.fillStyle = style.subtitleColor;
    // With a one-line title the subtitle moves up instead of leaving a gap.
    const shift = (lines.length - 2) * LAYOUT.titleLineHeight;
    ctx.fillText(subtitle, cx, (LAYOUT.subtitleBaseline + shift) * s);
  }
}

// ---------------------------------------------------------------------------
// Phone
// ---------------------------------------------------------------------------

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Average colour of the top or bottom strip of an image, as [r, g, b]. */
function stripColor(image, top) {
  const c = createCanvas(image.width, 6);
  const ctx = c.getContext('2d');
  ctx.drawImage(image, 0, top ? 0 : image.height - 6, image.width, 6, 0, 0, image.width, 6);
  const { data } = ctx.getImageData(Math.floor(image.width * 0.25), 0, Math.floor(image.width * 0.5), 6);
  const sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += data[i + k];
  const n = data.length / 4;
  return sum.map((v) => Math.round(v / n));
}

function drawStatusBar(ctx, ox, oy, s, system, style) {
  const P = (v) => v * s;
  const color = style.statusBarColor;
  ctx.fillStyle = color;

  ctx.font = font(registerFont(style.statusBarFont), P(40));
  ctx.textBaseline = 'alphabetic';
  if (system === 'ios') {
    ctx.textAlign = 'center';
    ctx.fillText('9:41', ox + P(119.5), oy + P(89.5));
  } else {
    ctx.textAlign = 'left';
    ctx.fillText('9:41', ox + P(70), oy + P(88));
  }

  // Signal: four bars
  [10, 16, 21, 27].forEach((h, i) => {
    roundRect(ctx, ox + P(632 + i * 11.7), oy + P(88 - h), P(8), P(h), P(2));
    ctx.fill();
  });

  // Wi-Fi: a dot and two arcs
  const wx = ox + P(710);
  const wy = oy + P(86);
  const from = -Math.PI / 2 - Math.PI / 4;
  const to = -Math.PI / 2 + Math.PI / 4;
  ctx.beginPath();
  ctx.moveTo(wx, wy);
  ctx.arc(wx, wy, P(9), from, to);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = P(5);
  for (const r of [16.5, 24]) {
    ctx.beginPath();
    ctx.arc(wx, wy, P(r), from, to);
    ctx.stroke();
  }

  // Battery: faint outline, full charge and cap
  const faint = rgbaOf(color, 0.45);
  ctx.strokeStyle = faint;
  ctx.lineWidth = P(2.5);
  roundRect(ctx, ox + P(753.25), oy + P(62.25), P(55.5), P(25.5), P(8));
  ctx.stroke();
  roundRect(ctx, ox + P(757), oy + P(66), P(48), P(18), P(4.5));
  ctx.fill();
  ctx.fillStyle = faint;
  roundRect(ctx, ox + P(812), oy + P(71), P(4), P(9), P(2));
  ctx.fill();
}

/** The phone with its top-left corner at (x, y); every LAYOUT measure is multiplied by `k`. */
function drawPhone(ctx, x, y, k, image, system, statusBar, style) {
  const t = LAYOUT.phone;
  const w = t.width * k;
  const h = t.height * k;

  for (const shadow of LAYOUT.shadows) {
    ctx.save();
    ctx.shadowColor = shadow.color;
    ctx.shadowBlur = shadow.blur * k;
    ctx.shadowOffsetY = shadow.y * k;
    ctx.fillStyle = style.frameRimColor;
    roundRect(ctx, x, y, w, h, t.radius * k);
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = style.frameRimColor;
  roundRect(ctx, x, y, w, h, t.radius * k);
  ctx.fill();
  for (const [inset, color] of [
    [LAYOUT.rim, style.frameColor],
    [LAYOUT.innerLine, style.frameInnerColor],
  ]) {
    const m = inset * k;
    ctx.fillStyle = color;
    roundRect(ctx, x + m, y + m, w - 2 * m, h - 2 * m, (t.radius - inset) * k);
    ctx.fill();
  }

  const b = LAYOUT.bezel * k;
  const sx = x + b;
  const sy = y + b;
  const sw = w - 2 * b;
  const sh = h - 2 * b;
  ctx.save();
  roundRect(ctx, sx, sy, sw, sh, LAYOUT.screenRadius * k);
  ctx.clip();

  const scaledHeight = image.height * (sw / image.width);
  const drawBar = statusBar === 'draw';
  const top = drawBar ? sy + LAYOUT.statusBarHeight * k : sy;

  ctx.fillStyle = rgbOf(stripColor(image, true));
  ctx.fillRect(sx, sy, sw, sh);
  if (top + scaledHeight < sy + sh) {
    ctx.fillStyle = rgbOf(stripColor(image, false));
    ctx.fillRect(sx, top + scaledHeight, sw, sy + sh - top - scaledHeight);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, sx, top, sw, scaledHeight);

  if (drawBar) drawStatusBar(ctx, sx, sy, k, system, style);

  // Camera: Dynamic Island on iOS, punch hole on Android
  ctx.fillStyle = '#000000';
  if (system === 'ios') {
    roundRect(ctx, sx + sw / 2 - 143 * k, sy + 24 * k, 286 * k, 84 * k, 42 * k);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(sx + sw / 2, sy + 68 * k, 21 * k, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderScreen(job, style, warn) {
  const { width, height, system } = STORES[job.store];
  const s = width / BASE_WIDTH;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = style.background;
  ctx.fillRect(0, 0, width, height);
  drawText(ctx, s, width / 2, style, job.title, job.subtitle, warn);
  drawPhone(ctx, LAYOUT.phone.x * s, LAYOUT.phone.y * s, s, job.image, system, job.statusBar, style);
  return ctx.getImageData(0, 0, width, height);
}

function renderFeatureGraphic(job, style, warn) {
  const F = FEATURE;
  const canvas = createCanvas(F.width, F.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = style.background;
  ctx.fillRect(0, 0, F.width, F.height);

  const withPhone = Boolean(job.image);
  const maxWidth = withPhone ? F.phone.x - F.textGap - F.margin : F.width - 2 * F.margin;
  const x = withPhone ? F.margin : F.width / 2;
  ctx.textAlign = withPhone ? 'left' : 'center';
  ctx.textBaseline = 'alphabetic';

  const lines = job.title.split('\n');
  const titleFamily = registerFont(style.titleFont);
  const titleSize = fitSize(ctx, titleFamily, F.titleSize, lines, maxWidth, warn, 'title');
  const lineHeight = (F.titleLineHeight * titleSize) / F.titleSize;
  let subFamily;
  let subSize = 0;
  if (job.subtitle) {
    subFamily = registerFont(style.subtitleFont);
    subSize = fitSize(ctx, subFamily, F.subtitleSize, [job.subtitle], maxWidth, warn, 'subtitle');
  }

  // Centre the text block vertically, measured from the top of the first line's capitals to
  // the subtitle's baseline.
  const cap = titleSize * 0.72;
  const blockHeight = cap + (lines.length - 1) * lineHeight + (subSize ? F.subtitleGap + subSize * 1.05 : 0);
  const firstBaseline = (F.height - blockHeight) / 2 + cap;

  ctx.font = font(titleFamily, titleSize);
  ctx.fillStyle = style.titleColor;
  lines.forEach((line, i) => ctx.fillText(line, x, firstBaseline + i * lineHeight));
  if (subSize) {
    ctx.font = font(subFamily, subSize);
    ctx.fillStyle = style.subtitleColor;
    ctx.fillText(job.subtitle, x, firstBaseline + (lines.length - 1) * lineHeight + F.subtitleGap + subSize * 1.05);
  }

  if (withPhone) {
    const k = F.phone.width / LAYOUT.phone.width;
    drawPhone(ctx, F.phone.x, F.phone.y, k, job.image, 'android', job.statusBar, style);
  }
  return ctx.getImageData(0, 0, F.width, F.height);
}

// ---------------------------------------------------------------------------
// 24-bit PNG, no alpha channel: neither store accepts transparency.
// ---------------------------------------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodeRgbPng({ width, height, data }) {
  const row = width * 3 + 1;
  const raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const o = y * row + 1 + x * 3;
      raw[o] = data[i];
      raw[o + 1] = data[i + 1];
      raw[o + 2] = data[i + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Planning and validation: every problem is collected and reported at once.
// ---------------------------------------------------------------------------

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function checkKeys(obj, known, where, warnings) {
  for (const key of Object.keys(obj)) {
    if (!known.includes(key)) warnings.push(`${where}: unknown key "${key}" is ignored (known: ${known.join(', ')})`);
  }
}

function readStyle(config, configDir, errors, warnings) {
  const raw = config.style ?? {};
  if (!isObject(raw)) {
    errors.push('"style" must be an object');
    return { ...DEFAULT_STYLE };
  }
  checkKeys(raw, Object.keys(DEFAULT_STYLE), 'style', warnings);
  const style = { ...DEFAULT_STYLE, ...raw };
  for (const key of FONT_KEYS) {
    if (raw[key] !== undefined) style[key] = resolve(configDir, String(raw[key]));
    if (!existsSync(style[key])) errors.push(`style.${key}: font not found: ${style[key]}`);
  }
  for (const key of COLOR_KEYS) {
    if (typeof style[key] !== 'string' || !HEX.test(style[key])) {
      errors.push(`style.${key}: use a hex colour like "#15191e" (got ${JSON.stringify(style[key])})`);
    }
  }
  for (const key of ['titleSize', 'subtitleSize']) {
    if (typeof style[key] !== 'number' || !(style[key] > 0)) errors.push(`style.${key}: must be a positive number`);
  }
  return style;
}

/** Locales as [{ key, appstore, play }]; one entry with key null when the config has none. */
function readLocales(config, errors, warnings) {
  const raw = config.locales;
  if (raw === undefined) return [{ key: null, appstore: null, play: null }];
  let entries;
  if (Array.isArray(raw)) entries = raw.map((k) => [k, {}]);
  else if (isObject(raw)) entries = Object.entries(raw);
  else {
    errors.push('"locales" must be a list of locale codes or an object of locales');
    return [{ key: null, appstore: null, play: null }];
  }
  if (!entries.length) errors.push('"locales" is empty');

  const locales = [];
  for (const [key, value] of entries) {
    if (typeof key !== 'string' || !key) {
      errors.push(`locales: invalid locale ${JSON.stringify(key)}`);
      continue;
    }
    if (typeof value === 'string') {
      locales.push({ key, appstore: value, play: value });
    } else if (isObject(value)) {
      checkKeys(value, KNOWN_KEYS.locale, `locales.${key}`, warnings);
      locales.push({ key, appstore: value.appstore ?? key, play: value.play ?? key });
    } else {
      errors.push(`locales.${key}: must be a store code like "es-ES" or { "appstore": ..., "play": ... }`);
    }
  }
  for (const store of Object.keys(STORES)) {
    const seen = new Map();
    for (const l of locales) {
      if (seen.has(l[store])) errors.push(`locales: "${seen.get(l[store])}" and "${l.key}" both map to ${store} code "${l[store]}"`);
      seen.set(l[store], l.key);
    }
  }
  return locales;
}

/** A text that can be a string or { locale: string }. */
function localized(value, locale, where, errors) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'string') return value;
  if (isObject(value)) {
    if (locale.key === null) {
      errors.push(`${where}: texts by locale need a "locales" list in the config`);
      return undefined;
    }
    if (typeof value[locale.key] !== 'string' || !value[locale.key]) {
      errors.push(`${where}: no text for locale "${locale.key}"`);
      return undefined;
    }
    return value[locale.key];
  }
  errors.push(`${where}: must be text, or an object of texts by locale`);
  return undefined;
}

function outputPath(outDir, layout, store, locale, file, feature) {
  if (layout === 'fastlane') {
    if (store === 'appstore') return join(outDir, 'screenshots', locale.appstore, file);
    const images = join(outDir, 'metadata', 'android', locale.play, 'images');
    return feature ? join(images, 'featureGraphic.png') : join(images, 'phoneScreenshots', file);
  }
  const base = locale.key === null ? outDir : join(outDir, locale.key);
  return join(base, STORES[store].folder, file);
}

function plan(config, ctx) {
  const { configDir, outDir, errors, warnings } = ctx;
  if (!isObject(config)) {
    errors.push('the config must be a JSON object');
    return [];
  }
  checkKeys(config, KNOWN_KEYS.config, 'config', warnings);

  const inputDir = resolve(configDir, config.input ?? 'screenshots');
  if (!existsSync(inputDir)) errors.push(`input folder not found: ${inputDir}`);

  const layout = config.layout ?? 'folders';
  if (!['folders', 'fastlane'].includes(layout)) errors.push(`layout: use "folders" or "fastlane" (got ${JSON.stringify(layout)})`);

  const stores = config.stores ?? Object.keys(STORES);
  if (!Array.isArray(stores) || !stores.length) errors.push('"stores" must be a non-empty list');
  for (const store of [].concat(stores)) {
    if (!(store in STORES)) errors.push(`stores: unknown store "${store}" (use appstore or play)`);
  }
  const validStores = [].concat(stores).filter((s) => s in STORES);

  const locales = readLocales(config, errors, warnings);
  if (layout === 'fastlane' && locales[0]?.key === null) {
    errors.push('layout "fastlane" needs "locales", for the folder names (for example ["en-US"])');
  }

  // Screenshot paths: <input>/<locale>/<name> when that exists, otherwise <input>/<name>.
  const sharedByLocale = new Map(); // locale key -> { shared: Set, own: Set } of screenshot names
  const screenshotPath = (name, locale, where) => {
    if (typeof name !== 'string' || !name) {
      errors.push(`${where}: "screenshot" must be a file name`);
      return null;
    }
    if (locale.key !== null) {
      if (!sharedByLocale.has(locale.key)) sharedByLocale.set(locale.key, { shared: new Set(), own: new Set() });
      const use = sharedByLocale.get(locale.key);
      const own = join(inputDir, locale.key, name);
      if (existsSync(own)) {
        use.own.add(name);
        return own;
      }
      use.shared.add(name);
    }
    const shared = join(inputDir, name);
    if (!existsSync(shared)) {
      const tried = locale.key !== null ? `${join(inputDir, locale.key, name)} or ${shared}` : shared;
      errors.push(`${where}: screenshot not found: ${tried}`);
      return null;
    }
    return shared;
  };

  const checkTitle = (title, raw, where) => {
    if (raw === undefined) {
      errors.push(`${where}: "title" is missing`);
      return false;
    }
    if (title === undefined) return false; // already reported by localized()
    if (title.split('\n').length > 2) errors.push(`${where}: titles have at most two lines: ${JSON.stringify(title)}`);
    return true;
  };
  const checkStatusBar = (value, where) => {
    if (!['draw', 'keep'].includes(value)) errors.push(`${where}: "statusBar" must be "draw" or "keep" (got ${JSON.stringify(value)})`);
  };

  const jobs = [];
  const items = config.screenshots;
  if (!Array.isArray(items) || !items.length) {
    errors.push('"screenshots" must be a non-empty list');
  } else {
    const files = new Set();
    const counts = Object.fromEntries(validStores.map((s) => [s, 0]));
    items.forEach((item, index) => {
      const at = `screenshots[${index}]`;
      if (!isObject(item)) {
        errors.push(`${at}: must be an object`);
        return;
      }
      checkKeys(item, KNOWN_KEYS.item, at, warnings);
      const { file } = item;
      if (typeof file !== 'string' || !file) {
        errors.push(`${at}: "file" (the output name) is missing`);
        return;
      }
      if (!/\.png$/i.test(file)) errors.push(`${file}: "file" must end in .png (the images are written as PNG)`);
      if (files.has(file)) errors.push(`${file}: used by more than one screenshot`);
      if (file === FEATURE.file) errors.push(`${file}: this name is reserved for the feature graphic`);
      files.add(file);

      for (const store of validStores) {
        const own = item[store] ?? {};
        if (own === false) continue;
        if (!isObject(own)) {
          errors.push(`${file}.${store}: must be an object of overrides or false`);
          continue;
        }
        checkKeys(own, KNOWN_KEYS.override, `${file}.${store}`, warnings);
        counts[store]++;
        for (const locale of locales) {
          const where = [store, locale.key, file].filter(Boolean).join(' ');
          // Checks that don't depend on the store are labelled without it, so they are reported once.
          const sameForStores = [own.screenshot ? store : null, locale.key, file].filter(Boolean).join(' ');
          const rawTitle = own.title ?? item.title;
          const title = localized(rawTitle, locale, `${where}: title`, errors);
          const subtitle = localized(own.subtitle ?? item.subtitle, locale, `${where}: subtitle`, errors);
          const statusBar = own.statusBar ?? item.statusBar ?? 'draw';
          const ok = checkTitle(title, rawTitle, where);
          checkStatusBar(statusBar, own.statusBar ? `${file}.${store}` : file);
          const path = screenshotPath(own.screenshot ?? item.screenshot ?? file, locale, sameForStores);
          if (ok && path) {
            jobs.push({
              kind: 'screen', label: where, store, locale, file, title, subtitle, statusBar, path,
              out: outputPath(outDir, layout, store, locale, file, false),
            });
          }
        }
      }
    });

    for (const store of validStores) {
      const { min, max, recommended } = STORES[store];
      const n = counts[store];
      if (n > max) errors.push(`${store}: ${n} screenshots, the store accepts at most ${max}`);
      else if (n < min) errors.push(`${store}: ${n} screenshots, the store needs at least ${min}`);
      else if (recommended && n < recommended) {
        warnings.push(`${store}: ${n} screenshots; Play needs at least ${recommended} for its large-format recommendations`);
      }
    }
  }

  const feature = config.featureGraphic;
  if (feature !== undefined) {
    if (!isObject(feature)) {
      errors.push('"featureGraphic" must be an object');
    } else if (!validStores.includes('play')) {
      warnings.push('featureGraphic is ignored: "play" is not in "stores"');
    } else {
      checkKeys(feature, KNOWN_KEYS.feature, 'featureGraphic', warnings);
      const statusBar = feature.statusBar ?? 'draw';
      checkStatusBar(statusBar, 'featureGraphic');
      for (const locale of locales) {
        const where = ['play', locale.key, FEATURE.file].filter(Boolean).join(' ');
        const title = localized(feature.title, locale, `${where}: title`, errors);
        const subtitle = localized(feature.subtitle, locale, `${where}: subtitle`, errors);
        const ok = checkTitle(title, feature.title, where);
        const path = feature.screenshot === undefined ? null : screenshotPath(feature.screenshot, locale, where);
        if (ok && (feature.screenshot === undefined || path)) {
          jobs.push({
            kind: 'feature', label: where, store: 'play', locale, file: FEATURE.file, title, subtitle, statusBar, path,
            out: outputPath(outDir, layout, 'play', locale, FEATURE.file, true),
          });
        }
      }
    }
  } else if (validStores.includes('play')) {
    warnings.push('no "featureGraphic": Google Play needs a 1024 × 500 feature graphic to publish');
  }

  if (locales.length > 1) {
    for (const [key, { shared, own }] of sharedByLocale) {
      if (!shared.size) continue;
      const which = own.size ? `${shared.size} of ${shared.size + own.size} screenshots` : 'every screenshot';
      warnings.push(
        `${key}: ${which} come${own.size ? '' : 's'} from the shared folder, not ${join(inputDir, key)}; ` +
          'the app UI in them is in one language for every locale',
      );
    }
  }
  return jobs;
}

function checkContrast(style, warnings) {
  const bg = parseHex(style.background);
  const title = contrast(parseHex(style.titleColor), bg);
  const subtitle = contrast(parseHex(style.subtitleColor), bg);
  // The title is large text (WCAG AA: 3:1); the subtitle reads as body text on a phone (4.5:1).
  if (title < 3) warnings.push(`title contrast is ${title.toFixed(1)}:1 against the background; aim for 4.5:1 or more`);
  if (subtitle < 4.5) warnings.push(`subtitle contrast is ${subtitle.toFixed(1)}:1 against the background; aim for 4.5:1 or more`);
  return { title, subtitle };
}

/** Loads every screenshot once and checks its shape, size and status bar contrast. */
async function loadImages(jobs, style, errors, warnings) {
  const images = new Map();
  for (const job of jobs) {
    if (!job.path) continue;
    if (!images.has(job.path)) {
      let image;
      try {
        image = await loadImage(job.path);
      } catch (e) {
        errors.push(`${job.path}: can't be read as an image (${e.message})`);
        images.set(job.path, null);
        continue;
      }
      images.set(job.path, image);
      const { width, height } = image;
      if (width > height) {
        warnings.push(`${job.path}: landscape (${width} × ${height}); the frame expects a portrait phone screenshot`);
      } else if (height / width < 1.7) {
        warnings.push(`${job.path}: ${width} × ${height} is not a phone shape (a tablet?); it will leave a band under the screenshot`);
      }
      const upscale = SCREEN_WIDTH / width;
      if (upscale > 1.5) {
        warnings.push(`${job.path}: only ${width} px wide, enlarged ${upscale.toFixed(1)}× on the App Store image; it may look soft`);
      }
    }
    job.image = images.get(job.path);
    if (job.image && job.statusBar === 'draw') {
      const ratio = contrast(parseHex(style.statusBarColor), stripColor(job.image, true));
      if (ratio < 3) {
        const other = contrast([255, 255, 255], stripColor(job.image, true)) > ratio ? '#ffffff' : '#15191e';
        const label = [job.locale.key, job.file].filter(Boolean).join(' ');
        warnings.push(
          `${label}: status bar is ${ratio.toFixed(1)}:1 against the top of the screenshot; ` +
            `try "statusBarColor": "${other}" (or "statusBar": "keep" if it already has one)`,
        );
      }
    }
  }
}

function filterJobs(jobs, only, locales, errors) {
  if (!only.length) return jobs;
  const fileNames = new Set(jobs.map((j) => j.file));
  const localeKeys = new Set(locales.map((l) => l.key).filter(Boolean));
  const want = { store: [], locale: [], file: [] };
  for (const value of only) {
    if (value in STORES) want.store.push(value);
    else if (localeKeys.has(value)) want.locale.push(value);
    else if (fileNames.has(value)) want.file.push(value);
    else if (value === 'feature-graphic') want.file.push(FEATURE.file);
    else errors.push(`--only ${value}: not a store, a locale or a screenshot of this config`);
  }
  return jobs.filter(
    (j) =>
      (!want.store.length || want.store.includes(j.store)) &&
      (!want.locale.length || want.locale.includes(j.locale.key)) &&
      (!want.file.length || want.file.includes(j.file)),
  );
}

// ---------------------------------------------------------------------------

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const configPath = resolve(opts.config);
  const configDir = dirname(configPath);
  let config;
  try {
    config = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch (e) {
    throw new Error(`Can't read the config ${configPath}: ${e.message}`);
  }

  const errors = [];
  const warnings = [];
  const outDir = opts.out ? resolve(opts.out) : resolve(configDir, config?.output ?? 'store-screenshots');
  const style = readStyle(config ?? {}, configDir, errors, warnings);
  let jobs = plan(config, { configDir, outDir, errors, warnings });
  const locales = readLocales(config ?? {}, [], []);
  jobs = filterJobs(jobs, opts.only, locales, errors);
  if (!errors.length && !jobs.length) errors.push('nothing to generate with these --only values');

  let ratios;
  if (!errors.length) {
    ratios = checkContrast(style, warnings);
    await loadImages(jobs, style, errors, warnings);
  }
  if (errors.length) {
    for (const w of new Set(warnings)) console.error(`warning: ${w}`);
    for (const e of new Set(errors)) console.error(`error:   ${e}`);
    process.exitCode = 1;
    return;
  }

  // Render everything (even with --check, so that text that doesn't fit is reported).
  for (const job of jobs) {
    const warn = (msg) => warnings.push(`${job.label}: ${msg}`);
    const pixels = job.kind === 'feature' ? renderFeatureGraphic(job, style, warn) : renderScreen(job, style, warn);
    if (opts.check) continue;
    mkdirSync(dirname(job.out), { recursive: true });
    writeFileSync(job.out, encodeRgbPng(pixels));
    console.log(`${job.label.padEnd(30)} ${job.out}`);
  }

  console.log(
    `${opts.check ? 'Checked' : 'Wrote'} ${jobs.length} image${jobs.length === 1 ? '' : 's'}. ` +
      `Contrast: title ${ratios.title.toFixed(1)}:1, subtitle ${ratios.subtitle.toFixed(1)}:1.`,
  );
  for (const w of new Set(warnings)) console.warn(`warning: ${w}`);
}

main().catch((e) => {
  console.error(`error:   ${e.message}`);
  process.exitCode = 1;
});
