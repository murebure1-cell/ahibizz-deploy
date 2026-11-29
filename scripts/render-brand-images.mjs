// Draws the application icons and the e-mail logo from the supplied logo paths, in the colours
// of the current look. Run with `node scripts/render-brand-images.mjs` after the logo or the
// colours change, then raise the cache name in public/sw.js so installed apps take the new files.
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { logoLetters, logoSymbol, logoViewBox } from "../src/components/brand/logo-paths.ts";

const graphite = "#0b0d10";
const mint = "#7be3b7";
const white = "#f3f5f7";

const mark = (await readFile("public/app-icons/source-mark.svg", "utf8"))
  .replace(/<title>.*?<\/title>/, "")
  .replaceAll('fill="#ffffff"', `fill="${mint}"`);

/** The symbol centred on a graphite square; `share` is the part of the side it may take. */
async function icon(file, side, share) {
  const inner = Math.round(side * share);
  const symbol = await sharp(Buffer.from(mark), { density: 1200 })
    .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  await sharp({ create: { width: side, height: side, channels: 3, background: graphite } })
    .composite([{ input: symbol, gravity: "centre" }])
    .png({ compressionLevel: 9 })
    .toFile(file);
}

await icon("public/app-icons/icon-192.png", 192, 0.56);
await icon("public/app-icons/icon-512.png", 512, 0.56);
// Android cuts a maskable icon to a circle of 80% of the side; the symbol stays well inside it.
await icon("public/app-icons/maskable-512.png", 512, 0.46);
await icon("public/app-icons/apple-touch-icon.png", 180, 0.56);

// The e-mail header is graphite in both themes, so the logo is drawn on that colour: symbol and
// "bizz" light, "ahi" and the full stop mint. 368 x 100 is shown at 147 x 40 in the layout.
const path = (p, fill) => `<path transform="${p.transform}" d="${p.d}" fill="${fill}"/>`;
const [x, y, w, h] = logoViewBox.split(" ").map(Number);
const pad = 14;
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - pad} ${y - pad * 1.2} ${w + pad * 2} ${h + pad * 2.4}">${[
  ...logoSymbol.map((p) => path(p, white)),
  ...logoLetters.map((p, i) => path(p, i < 3 || i === 7 ? mint : white)),
].join("")}</svg>`;
const wordmark = await sharp(Buffer.from(logo), { density: 600 })
  .resize(368, 100, { fit: "contain", background: graphite })
  .png()
  .toBuffer();
await sharp({ create: { width: 368, height: 100, channels: 3, background: graphite } })
  .composite([{ input: wordmark, gravity: "centre" }])
  .png({ compressionLevel: 9 })
  .toFile("public/brand/email-wordmark.png");
