# AhiBizz application icons

These icons use the three-path AhiBizz symbol in `source-mark.svg`, the same shapes as in
`public/brand/ahi-logo-white.svg`. The wordmark is left out so the symbol stays legible at
launcher sizes.

- Background: graphite `#0b0d10`, opaque to the corners (no border, no transparent corners).
- Symbol: mint `#7be3b7`, centred without distortion, 56% of the side as on the AppIkona board.
  The native app uses the same pair.
- `icon-192.png` and `icon-512.png`: ordinary application icons (`purpose: any`).
- `maskable-512.png`: opaque, full-bleed icon; the symbol (48% of the side) stays inside the
  central 80%-diameter safe circle (`purpose: maskable`).
- `monochrome-512.png`: the symbol in white on transparency, for Android themed icons.
- `apple-touch-icon.png`: 180 x 180 opaque icon; iOS applies its own corner mask.
- `favicon-32.png`, `favicon-16.png`, `icon.svg`: browser tab icons on a rounded graphite square.

Drawn by `node scripts/render-brand-images.mjs` with the project's Sharp, which also draws the
e-mail logo `public/brand/email-wordmark.png`. After drawing them again, raise the cache name in
`public/sw.js` (and in `tests/pwa.test.ts`) so installed apps take the new files.

The manifest screenshots in `public/app-screens/` (narrow 1080 x 1920, wide 1920 x 1080) are the
landing page of a local production build, taken with headless Chrome.
