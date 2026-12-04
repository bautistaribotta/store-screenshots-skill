// Builds App Store and Google Play screenshots: a flat background, a short two-line title,
// an optional subtitle and the real app screenshot inside a minimal phone frame.
//
//   node frame.mjs <config.json>                      # every screenshot, every store
//   node frame.mjs <config.json> --only play          # one store (appstore | play)
//   node frame.mjs <config.json> --only 1-home.png    # one screenshot (repeatable)
//   node frame.mjs <config.json> --out /tmp/preview   # write somewhere else
//
// The config format is documented in ../SKILL.md. Every layout measure below is in pixels of
// the 1320 × 2868 App Store canvas; other sizes are scaled from the canvas width.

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

export const STORES = {
  // App Store 6.9" (iPhone): the size App Store Connect asks for first.
  appstore: { width: 1320, height: 2868, folder: 'appstore', system: 'ios' },
  // Google Play phone, 9:16: the minimum for the large-format recommendations.
  play: { width: 1080, height: 1920, folder: 'play', system: 'android' },
};

// ---------------------------------------------------------------------------
// Arguments and config
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = { config: null, out: null, only: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') opts.out = argv[++i];
    else if (a === '--only') opts.only.push(argv[++i]);
    else if (a === '--help' || a === '-h') {
      console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 10).join('\n'));
      process.exit(0);
    } else if (!opts.config && !a.startsWith('--')) opts.config = a;
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!opts.config) throw new Error('Usage: node frame.mjs <config.json> [--only appstore|play|<file>] [--out <dir>]');
  return opts;
}

const fontCache = new Map();
function registerFont(path) {
  if (!fontCache.has(path)) {
    if (!existsSync(path)) throw new Error(`Font not found: ${path}`);
    const family = `StoreFont${fontCache.size}`;
    GlobalFonts.registerFromPath(path, family);
    fontCache.set(path, family);
  }
  return fontCache.get(path);
}
const font = (family, size) => `${size}px "${family}"`;

function withAlpha(hex, alpha) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Average colour of the top or bottom strip of an image, to fill what it does not cover. */
function stripColor(image, top) {
  const c = createCanvas(image.width, 6);
  const ctx = c.getContext('2d');
  ctx.drawImage(image, 0, top ? 0 : image.height - 6, image.width, 6, 0, 0, image.width, 6);
  const { data } = ctx.getImageData(Math.floor(image.width * 0.25), 0, Math.floor(image.width * 0.5), 6);
  const sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += data[i + k];
  const n = data.length / 4;
  return `rgb(${sum.map((v) => Math.round(v / n)).join(',')})`;
}

/** Largest size, up to `size`, at which every line fits in `maxWidth`. */
function fitSize(ctx, family, size, lines, maxWidth) {
  ctx.font = font(family, size);
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  return widest > maxWidth ? Math.floor((size * maxWidth) / widest) : size;
}

function drawText(ctx, s, cx, style, title, subtitle) {
  const lines = title.split('\n');
  if (lines.length > 2) throw new Error(`Titles have at most two lines: "${title}"`);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  const titleFamily = registerFont(style.titleFont);
  const titleSize = fitSize(ctx, titleFamily, style.titleSize * s, lines, LAYOUT.textMaxWidth * s);
  ctx.font = font(titleFamily, titleSize);
  ctx.fillStyle = style.titleColor;
  lines.forEach((line, i) =>
    ctx.fillText(line, cx, (LAYOUT.titleFirstBaseline + i * LAYOUT.titleLineHeight) * s),
  );

  if (subtitle) {
    const subFamily = registerFont(style.subtitleFont);
    const subSize = fitSize(ctx, subFamily, style.subtitleSize * s, [subtitle], LAYOUT.textMaxWidth * s);
    ctx.font = font(subFamily, subSize);
    ctx.fillStyle = style.subtitleColor;
    // With a one-line title the subtitle moves up instead of leaving a gap.
    const shift = (lines.length - 2) * LAYOUT.titleLineHeight;
    ctx.fillText(subtitle, cx, (LAYOUT.subtitleBaseline + shift) * s);
  }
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
  const faint = withAlpha(color, 0.45);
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

async function drawPhone(ctx, s, screenshotPath, system, statusBar, style) {
  const t = LAYOUT.phone;
  const x = t.x * s;
  const y = t.y * s;
  const w = t.width * s;
  const h = t.height * s;

  for (const shadow of LAYOUT.shadows) {
    ctx.save();
    ctx.shadowColor = shadow.color;
    ctx.shadowBlur = shadow.blur * s;
    ctx.shadowOffsetY = shadow.y * s;
    ctx.fillStyle = style.frameRimColor;
    roundRect(ctx, x, y, w, h, t.radius * s);
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = style.frameRimColor;
  roundRect(ctx, x, y, w, h, t.radius * s);
  ctx.fill();
  for (const [inset, color] of [
    [LAYOUT.rim, style.frameColor],
    [LAYOUT.innerLine, style.frameInnerColor],
  ]) {
    const m = inset * s;
    ctx.fillStyle = color;
    roundRect(ctx, x + m, y + m, w - 2 * m, h - 2 * m, (t.radius - inset) * s);
    ctx.fill();
  }

  const b = LAYOUT.bezel * s;
  const sx = x + b;
  const sy = y + b;
  const sw = w - 2 * b;
  const sh = h - 2 * b;
  ctx.save();
  roundRect(ctx, sx, sy, sw, sh, LAYOUT.screenRadius * s);
  ctx.clip();

  const image = await loadImage(screenshotPath);
  const scaledHeight = image.height * (sw / image.width);
  const drawBar = statusBar === 'draw';
  const top = drawBar ? sy + LAYOUT.statusBarHeight * s : sy;

  ctx.fillStyle = stripColor(image, true);
  ctx.fillRect(sx, sy, sw, sh);
  if (top + scaledHeight < sy + sh) {
    ctx.fillStyle = stripColor(image, false);
    ctx.fillRect(sx, top + scaledHeight, sw, sy + sh - top - scaledHeight);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, sx, top, sw, scaledHeight);

  if (drawBar) drawStatusBar(ctx, sx, sy, s, system, style);

  // Camera: Dynamic Island on iOS, punch hole on Android
  ctx.fillStyle = '#000000';
  if (system === 'ios') {
    roundRect(ctx, sx + sw / 2 - 143 * s, sy + 24 * s, 286 * s, 84 * s, 42 * s);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(sx + sw / 2, sy + 68 * s, 21 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

async function render(item, store, style, inputDir, outDir) {
  const { width, height, system, folder } = STORES[store];
  const s = width / BASE_WIDTH;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = style.background;
  ctx.fillRect(0, 0, width, height);

  const own = item[store] ?? {};
  const screenshot = join(inputDir, own.screenshot ?? item.screenshot ?? item.file);
  if (!existsSync(screenshot)) throw new Error(`Screenshot not found: ${screenshot}`);

  drawText(ctx, s, width / 2, style, own.title ?? item.title, own.subtitle ?? item.subtitle);
  await drawPhone(ctx, s, screenshot, system, own.statusBar ?? item.statusBar ?? 'draw', style);

  const out = join(outDir, folder, item.file);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodeRgbPng(ctx.getImageData(0, 0, width, height)));
  return out;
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

const opts = parseArgs(process.argv.slice(2));
const configPath = resolve(opts.config);
const configDir = dirname(configPath);
const config = JSON.parse(readFileSync(configPath, 'utf8'));

const style = { ...DEFAULT_STYLE, ...config.style };
for (const key of ['titleFont', 'subtitleFont', 'statusBarFont']) {
  if (config.style?.[key]) style[key] = resolve(configDir, config.style[key]);
}
const inputDir = resolve(configDir, config.input ?? 'screenshots');
const outDir = opts.out ? resolve(opts.out) : resolve(configDir, config.output ?? 'store-screenshots');

const storesWanted = opts.only.filter((x) => x in STORES);
const filesWanted = opts.only.filter((x) => !(x in STORES));
const stores = storesWanted.length ? storesWanted : (config.stores ?? Object.keys(STORES));
const items = config.screenshots.filter((c) => !filesWanted.length || filesWanted.includes(c.file));
if (!items.length) throw new Error('No screenshot matches --only.');

for (const item of items) {
  for (const store of stores) {
    if (!(store in STORES)) throw new Error(`Unknown store "${store}" (use appstore or play)`);
    if (item[store] === false) continue;
    console.log(`${store.padEnd(8)} ${await render(item, store, style, inputDir, outDir)}`);
  }
}
