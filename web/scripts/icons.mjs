// Generates the favicon, Apple touch icon and PWA icons in web/public from the
// "Pulse Ring" brand mark: a white keepalive heartbeat wave framed by Kumo
// orange-200 (#ffd6a8) open renewal arcs on the brand orange (#f6821f).
// The 16×16 frame inside favicon.ico uses an optically simplified bold pulse so
// low-DPI browser tabs stay sharp; 32/48 px and all other assets use the full mark.
// Run with `node scripts/icons.mjs` after changing the design; the outputs
// are committed.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const OUT = path.resolve(import.meta.dirname, "..", "public");
const BRAND = "#f6821f"; // Kumo --text-color-kumo-brand
const ARC_TINT = "#ffd6a8"; // Kumo --color-orange-200

// Original geometry for ms365-e5-renew (256×256 grid, centered at 128, 128).
const ARC_TOP =
  "M41.03,64.81A107.5,107.5 0 0 1 214.97,64.81A11.5,11.5 0 0 1 196.36,78.33A84.5,84.5 0 0 0 59.64,78.33A11.5,11.5 0 0 1 41.03,64.81Z";
const ARC_BOTTOM =
  "M214.97,191.19A107.5,107.5 0 0 1 41.03,191.19A11.5,11.5 0 0 1 59.64,177.67A84.5,84.5 0 0 0 196.36,177.67A11.5,11.5 0 0 1 214.97,191.19Z";
const PULSE_WAVE =
  "M22,115.5L67.16,115.5L95.47,71.26A12.5,12.5 0 0 1 117.44,72.97L152.05,151.61L171.47,121.26A12.5,12.5 0 0 1 182,115.5L234,115.5A12.5,12.5 0 0 1 234,140.5L188.84,140.5L160.53,184.74A12.5,12.5 0 0 1 138.56,183.03L103.95,104.39L84.53,134.74A12.5,12.5 0 0 1 74,140.5L22,140.5A12.5,12.5 0 0 1 22,115.5Z";

// Optically simplified bold heartbeat pulse for the 16×16 ICO raster frame only.
const PULSE_WAVE_16 =
  "M18,111L56.98,111L86.48,45.06A17,17 0 0 1 118.08,46.5L156.11,157.65L172.48,121.06A17,17 0 0 1 188,111L238,111A17,17 0 0 1 238,145L199.02,145L169.52,210.94A17,17 0 0 1 137.92,209.5L99.89,98.35L83.52,134.94A17,17 0 0 1 68,145L18,145A17,17 0 0 1 18,111Z";

/** Full Pulse Ring icon on a 256 grid: `radius` 0 is a full-bleed square, `scale` sizes the glyph. */
function svg({ radius, scale }) {
  return `<!-- Original geometry for ms365-e5-renew: keepalive pulse wave framed by open renewal arcs. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="${radius}" fill="${BRAND}"/>
  <g transform="translate(128 128) scale(${scale}) translate(-128 -128)">
    <path fill="${ARC_TINT}" d="${ARC_TOP}"/>
    <path fill="${ARC_TINT}" d="${ARC_BOTTOM}"/>
    <path fill="#ffffff" d="${PULSE_WAVE}"/>
  </g>
</svg>
`;
}

const ROUNDED = svg({ radius: 56, scale: 0.82 });
// iOS rounds the corners itself and shows transparency as black.
const SQUARE = svg({ radius: 0, scale: 0.74 });
// Maskable icons are cropped to a circle of 80% of the size.
const MASKABLE = svg({ radius: 0, scale: 0.66 });
// 16×16 ICO frame drops the secondary arcs and thickens the pulse for crisp 1× tab rendering.
const ICO_16 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="56" fill="${BRAND}"/>
  <path fill="#ffffff" transform="translate(128 128) scale(0.86) translate(-128 -128)" d="${PULSE_WAVE_16}"/>
</svg>
`;

const PNGS = [
  { file: "apple-touch-icon.png", size: 180, svg: SQUARE },
  { file: "icon-192.png", size: 192, svg: ROUNDED },
  { file: "icon-512.png", size: 512, svg: ROUNDED },
  { file: "icon-maskable-512.png", size: 512, svg: MASKABLE },
];
const ICO_FRAMES = [
  { size: 16, svg: ICO_16 },
  { size: 32, svg: ROUNDED },
  { size: 48, svg: ROUNDED },
];

async function render(page, source, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}img{display:block}</style>` +
      `<img width="${size}" height="${size}" src="data:image/svg+xml;base64,${Buffer.from(source).toString("base64")}">`,
  );
  await page.locator("img").evaluate((img) => img.decode());
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

/** An ICO file holding PNG images, which every current browser reads. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4); // color planes
    header.writeUInt16LE(32, e + 6); // bits per pixel
    header.writeUInt32LE(png.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.png)]);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await writeFile(path.join(OUT, "favicon.svg"), ROUNDED);
  for (const { file, size, svg: source } of PNGS) {
    await writeFile(path.join(OUT, file), await render(page, source, size));
  }
  const icoImages = [];
  for (const { size, svg: source } of ICO_FRAMES) {
    icoImages.push({ size, png: await render(page, source, size) });
  }
  await writeFile(path.join(OUT, "favicon.ico"), ico(icoImages));
} finally {
  await browser.close();
}
console.log(`Wrote favicon.svg, favicon.ico and ${PNGS.length} PNG icons to ${OUT}`);
