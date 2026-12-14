// Draws the application icons and the e-mail logo from the supplied logo paths, in the colours
// of the current look. Run with `node scripts/render-brand-images.mjs` after the logo or the
// colours change, then raise the cache name in public/sw.js so installed apps take the new files.
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { logoLetters, logoSymbol, logoViewBox } from "../src/components/brand/logo-paths.ts";

const graphite = "#0b0d10";
const mint = "#7be3b7";
const white = "#f3f5f7";

const mark = (await readFile("public/app-icons/source-mark.svg", "utf8"))
  .replace(/<title>.*?<\/title>/, "")
  .replaceAll('fill="#ffffff"', `fill="${mint}"`);

/** The symbol in `fill`, `inner` pixels square, transparent around it. */
function symbol(inner, fill = mint) {
  return sharp(Buffer.from(mark.replaceAll(`fill="${mint}"`, `fill="${fill}"`)), { density: 1200 })
    .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

/**
 * The application icon as on the AppIkona board: the symbol centred on a graphite square that is
 * opaque to the corners, `share` of the side (74 of 132 on the board). Launchers round the
 * corners themselves, so the file has no border and no transparent corners of its own.
 */
async function icon(file, side, share) {
  await sharp({ create: { width: side, height: side, channels: 3, background: graphite } })
    .composite([{ input: await symbol(Math.round(side * share)), gravity: "centre" }])
    .png({ compressionLevel: 9 })
    .toFile(file);
}

/** Browser tabs round nothing, so the small favicons carry the rounded square themselves. */
async function favicon(file, side) {
  const radius = Math.round(side * 0.22);
  const square = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><rect width="${side}" height="${side}" rx="${radius}" fill="${graphite}"/></svg>`;
  await sharp(Buffer.from(square))
    .composite([{ input: await symbol(Math.round(side * 0.7)), gravity: "centre" }])
    .png({ compressionLevel: 9 })
    .toFile(file);
}

await icon("public/app-icons/icon-192.png", 192, 0.56);
await icon("public/app-icons/icon-512.png", 512, 0.56);
// Android cuts a maskable icon to its own shape within a circle of 80% of the side; the symbol
// stays inside it (40 of 84 on the board's safe-zone drawing).
await icon("public/app-icons/maskable-512.png", 512, 0.48);
await icon("public/app-icons/apple-touch-icon.png", 180, 0.56);
// Android's themed icons take only the shape: the symbol in white on nothing, in the safe zone.
await sharp({
  create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
})
  .composite([{ input: await symbol(Math.round(512 * 0.48), "#ffffff"), gravity: "centre" }])
  .png({ compressionLevel: 9 })
  .toFile("public/app-icons/monochrome-512.png");
await favicon("public/app-icons/favicon-32.png", 32);
await favicon("public/app-icons/favicon-16.png", 16);
// The same rounded square as a vector favicon; the symbol keeps its own 150 x 145 box.
const paths = mark.slice(mark.indexOf("<path"), mark.lastIndexOf("</svg>")).trim();
await writeFile(
  "public/app-icons/icon.svg",
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${graphite}"/><svg x="77" y="77" width="358" height="358" viewBox="210 240 150 145">${paths}</svg></svg>\n`,
);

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
