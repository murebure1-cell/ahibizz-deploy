import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/**
 * The landing page's second colour, "A · Koral" (owner, 2026-12-02): coral text keeps at least
 * 4.5:1 on every field it stands on, in both themes, and coral stays out of buttons and links.
 */
const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const globals = read("app/globals.css");

type Rgba = [number, number, number, number];

/** The tokens of one theme: the dark theme's own values, then what it keeps from the light. */
function tokens(theme: "light" | "dark") {
  const values = new Map<string, string>();
  const selectors = theme === "light" ? [":root {"] : [':root[data-theme="dark"] {', ":root {"];
  for (const selector of selectors) collect(selector, values);
  return (name: string) => {
    const value = values.get(name);
    assert.ok(value, `${name} (${theme})`);
    return parse(value);
  };
}

function collect(selector: string, values: Map<string, string>) {
  let from = 0;
  for (;;) {
    const at = globals.indexOf(selector, from);
    if (at < 0) break;
    const end = globals.indexOf("}", at);
    const block = globals.slice(at, end);
    for (const [, name = "", value = ""] of block.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
      if (!values.has(name)) values.set(name, value.trim());
    }
    from = end;
  }
}

function parse(value: string): Rgba {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = Number.parseInt(hex[1] ?? "", 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgb = value.match(/^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/);
  assert.ok(rgb, `not a colour: ${value}`);
  return [
    Number(rgb[1]),
    Number(rgb[2]),
    Number(rgb[3]),
    rgb[4] === undefined ? 1 : Number(rgb[4]),
  ];
}

/** Lays a colour with alpha over an opaque one. */
const over = (top: Rgba, base: Rgba): Rgba => [
  top[0] * top[3] + base[0] * (1 - top[3]),
  top[1] * top[3] + base[1] * (1 - top[3]),
  top[2] * top[3] + base[2] * (1 - top[3]),
  1,
];

const luminance = ([r, g, b]: Rgba) => {
  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

const contrast = (a: Rgba, b: Rgba) => {
  const hi = Math.max(luminance(a), luminance(b));
  const lo = Math.min(luminance(a), luminance(b));
  return (hi + 0.05) / (lo + 0.05);
};

for (const theme of ["light", "dark"] as const) {
  test(`coral text reads at 4.5:1 or more on its fields (${theme})`, () => {
    const t = tokens(theme);
    const page = t("--ui-page");
    const surface = t("--ui-surface");
    const text = t("--ui-warm-text");
    // Za sestre: the field, and in the dark the strongest point of its coral light.
    const sisters = over(t("--ui-warm-bg"), page);
    const fields: Record<string, Rgba> = {
      page,
      surface,
      "soft on page (current step, feature tiles)": over(t("--ui-warm-soft"), page),
      "soft on surface (confirmed appointment)": over(t("--ui-warm-soft"), surface),
      "Za sestre": sisters,
      "Za sestre, in its light": over(t("--ui-warm-glow"), sisters),
    };
    for (const [name, field] of Object.entries(fields)) {
      const ratio = contrast(text, field);
      assert.ok(ratio >= 4.5, `${theme}: ${name} ${ratio.toFixed(2)}`);
    }
    // The check on the confirmed appointment is a mark, not text, but it reads as well.
    assert.ok(contrast(t("--ui-on-warm"), t("--ui-warm")) >= 4.5, `${theme}: check`);
  });
}

test("coral is not gold and stays off what can be pressed", () => {
  // Hue of the coral marks: red-orange, well away from the gold of the word Business.
  const hue = ([r, g, b]: Rgba) => {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max === min) return 0;
    if (max === r) return (((g - b) / (max - min)) * 60 + 360) % 360;
    if (max === g) return ((b - r) / (max - min)) * 60 + 120;
    return ((r - g) / (max - min)) * 60 + 240;
  };
  for (const theme of ["light", "dark"] as const) {
    const t = tokens(theme);
    for (const name of ["--ui-warm", "--ui-warm-text"]) {
      assert.ok(hue(t(name)) < 22, `${theme} ${name} hue ${hue(t(name)).toFixed(0)}`);
    }
    assert.ok(hue(t("--ui-gold")) > 35);
  }
  const buttons = read("app/globals.css").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const rule of buttons.matchAll(/\.button[^{]*\{[^}]*\}/g)) {
    assert.doesNotMatch(rule[0], /--ui-warm/);
  }
  // Coral stands only in the parts the owner chose.
  const allowed = new Set([
    "landing-hero.module.css",
    "landing-why.module.css",
    "landing-steps.module.css",
    "landing-features.module.css",
    "landing-sisters.module.css",
  ]);
  const landing = [
    "landing.module.css",
    "landing-hero.module.css",
    "landing-clip.module.css",
    "landing-features.module.css",
    "landing-why.module.css",
    "landing-steps.module.css",
    "landing-categories.module.css",
    "landing-sisters.module.css",
    "landing-members.module.css",
    "landing-bot.module.css",
    "landing-signup.module.css",
    "landing-install.module.css",
    "ahi-robot.module.css",
  ];
  for (const name of landing) {
    const css = read(`components/landing/${name}`);
    if (!allowed.has(name)) assert.doesNotMatch(css, /--(ui|landing)-(warm|glow|deep-warm)/, name);
  }
  // In those parts no link or button takes it.
  for (const name of allowed) {
    const css = read(`components/landing/${name}`).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, selector = "", body = ""] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/--ui-warm|--landing-deep-warm/.test(body)) {
        assert.doesNotMatch(
          selector,
          /\b(a|button|cta|primary|itemLink|stepButton)\b|:hover|:focus/,
          `${name}: ${selector.trim()}`,
        );
      }
    }
  }
});
