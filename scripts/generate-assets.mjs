/**
 * Regenerates the PNG brand assets in public/ from pulse.svg (Neural Editorial).
 * Run with: npm run generate-assets
 *
 * Outputs (sizes match the previously committed assets):
 *  - favicon-light.png / favicon-dark.png / favicon.png (192x192)
 *  - apple-touch-icon.png (180x180)
 *  - favicon.ico (48x48, PNG-compressed ICO entry)
 *  - og-image.png (1200x630, composited with the Pulse wordmark)
 *
 * logo-light.png / logo-dark.png were removed: nothing in src/, README or
 * config referenced them, and the light/dark favicon pair covers that role.
 */
import sharp from "sharp";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = join(root, "public");
const pulseSvg = await readFile(join(publicDir, "pulse.svg"));

async function renderIcon(file, size) {
  const out = join(publicDir, file);
  await sharp(pulseSvg).resize(size, size).png().toFile(out);
  console.log(`wrote public/${file} (${size}x${size})`);
}

function icoFromPng(png, size) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // image count
  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size;
  entry[1] = size >= 256 ? 0 : size;
  entry.writeUInt16LE(1, 4); // planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(6 + 16, 12);
  return Buffer.concat([header, entry, png]);
}

// Neural Editorial palette: dark slate background, violet/cyan accents
const OG_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="topGrad" x1="0" y1="0" x2="1200" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#7C3AED"/>
      <stop offset="50%" stop-color="#A78BFA"/>
      <stop offset="100%" stop-color="#22D3EE"/>
    </linearGradient>
    <linearGradient id="tileGrad" x1="148" y1="170" x2="320" y2="342" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#7C3AED"/>
      <stop offset="55%" stop-color="#A78BFA"/>
      <stop offset="100%" stop-color="#22D3EE"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="#0F172A"/>
  <path d="M0,455 C240,395 480,500 760,432 C980,382 1100,455 1200,420 L1200,630 L0,630 Z" fill="#192134"/>
  <path d="M0,505 C280,450 540,542 820,485 C1010,446 1110,508 1200,478 L1200,630 L0,630 Z" fill="#7C3AED" fill-opacity="0.22"/>
  <path d="M0,552 C260,516 520,582 800,536 C990,505 1110,558 1200,530 L1200,630 L0,630 Z" fill="#0E7490" fill-opacity="0.28"/>
  <path d="M0,592 C310,568 610,612 910,578 C1060,562 1140,595 1200,582 L1200,630 L0,630 Z" fill="#F8FAFC" fill-opacity="0.08"/>
  <rect width="1200" height="10" fill="url(#topGrad)"/>
  <rect x="84" y="88" width="1032" height="444" rx="34" fill="#192134" fill-opacity="0.94" stroke="#334155" stroke-width="2"/>
  <rect x="148" y="166" width="172" height="172" rx="34" fill="#0F172A" stroke="url(#tileGrad)" stroke-width="3"/>
  <text x="352" y="258" font-family="Arial, Helvetica, sans-serif" font-size="96" font-weight="800" fill="#F8FAFC">Pulse</text>
  <text x="355" y="314" font-family="Arial, Helvetica, sans-serif" font-size="34" fill="#94A3B8">Real-time AI &amp; Compute Release Tracker</text>
  <g font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="700" fill="#F8FAFC">
    <rect x="148" y="374" width="302" height="62" rx="31" fill="none" stroke="#A78BFA" stroke-width="2.5"/>
    <text x="299" y="414" text-anchor="middle">Official Releases</text>
    <rect x="470" y="374" width="292" height="62" rx="31" fill="none" stroke="#22D3EE" stroke-width="2.5"/>
    <text x="616" y="414" text-anchor="middle">Early Signals</text>
    <rect x="782" y="374" width="272" height="62" rx="31" fill="none" stroke="#4ADE80" stroke-width="2.5"/>
    <text x="918" y="414" text-anchor="middle">AI &amp; Compute</text>
  </g>
  <text x="148" y="492" font-family="Arial, Helvetica, sans-serif" font-size="27" fill="#94A3B8">pulse.yunyun.page</text>
</svg>`;

async function renderOg() {
  const logo = await sharp(pulseSvg).resize(148, 148).png().toBuffer();
  const out = join(publicDir, "og-image.png");
  await sharp(Buffer.from(OG_SVG))
    .composite([{ input: logo, left: 160, top: 178 }])
    .png()
    .toFile(out);
  console.log("wrote public/og-image.png (1200x630)");
}

await renderIcon("favicon-light.png", 192);
await renderIcon("favicon-dark.png", 192);
await renderIcon("favicon.png", 192);
await renderIcon("apple-touch-icon.png", 180);

const icoPng = await sharp(pulseSvg).resize(48, 48).png().toBuffer();
await writeFile(join(publicDir, "favicon.ico"), icoFromPng(icoPng, 48));
console.log("wrote public/favicon.ico (48x48)");

await renderOg();
