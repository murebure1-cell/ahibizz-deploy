// Draws the picture a shared link shows (Open Graph and Twitter, 1200 x 630) from the supplied
// logo paths, in the dark theme's tokens read from src/app/globals.css: the logo on graphite,
// symbol and "bizz" light, "ahi" and the full stop in the accent, as in the e-mail header. No
// gold: gold is only for the word Business. Run with `node scripts/og-image.mjs` after the logo
// or the colours change; the PNG is committed (public/og/ahibizz-1200x630.png).
import { mkdir, readFile } from "node:fs/promises";
import sharp from "sharp";
import { logoLetters, logoSymbol, logoViewBox } from "../src/components/brand/logo-paths.ts";

const css = await readFile("src/app/globals.css", "utf8");

/** A token's value in the first block of `selector` that defines it. */
function token(selector, name) {
  let from = 0;
  for (;;) {
    const start = css.indexOf(`${selector} {`, from);
    if (start < 0) throw new Error(`${name} is not defined in ${selector}`);
    const end = css.indexOf("}", start);
    const value = new RegExp(`\\s${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(
      css.slice(start, end),
    )?.[1];
    if (value) return value;
    from = end;
  }
}

const dark = ':root[data-theme="dark"]';
const graphite = token(dark, "--ui-page");
const accent = token(dark, "--ui-accent");
const light = token(":root", "--ui-on-ink");

const width = 1200;
const height = 630;
const path = (p, fill) => `<path transform="${p.transform}" d="${p.d}" fill="${fill}"/>`;
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${logoViewBox}">${[
  ...logoSymbol.map((p) => path(p, light)),
  ...logoLetters.map((p, i) => path(p, i < 3 || i === 7 ? accent : light)),
].join("")}</svg>`;
const mark = await sharp(Buffer.from(logo), { density: 600 })
  .resize(760, 230, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();

// A soft accent light behind the logo, as on the landing page's hero.
const field = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs><radialGradient id="g" cx="50%" cy="50%" r="60%">
    <stop offset="0" stop-color="${accent}" stop-opacity="0.16"/>
    <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
  </radialGradient></defs>
  <rect width="${width}" height="${height}" fill="${graphite}"/>
  <rect width="${width}" height="${height}" fill="url(#g)"/>
</svg>`;

await mkdir("public/og", { recursive: true });
await sharp(Buffer.from(field))
  .composite([{ input: mark, gravity: "centre" }])
  .png({ compressionLevel: 9 })
  .toFile("public/og/ahibizz-1200x630.png");
