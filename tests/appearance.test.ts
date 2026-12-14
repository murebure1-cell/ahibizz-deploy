import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import {
  appearanceBootstrap,
  defaultAppearance,
  isAppearance,
  resolveAppearance,
  themeColorFor,
  themeColors,
  toggledAppearance,
} from "../src/lib/appearance";

test("appearance accepts only supported preferences and system follows the OS", () => {
  for (const invalid of [undefined, null, {}, "Dark", "auto", "dark; color:red"])
    assert.equal(isAppearance(invalid), false);
  for (const value of ["system", "light", "dark"] as const) assert.equal(isAppearance(value), true);
  assert.equal(resolveAppearance("system", true), "dark");
  assert.equal(resolveAppearance("system", false), "light");
  assert.equal(resolveAppearance("light", true), "light");
  assert.equal(resolveAppearance("dark", false), "dark");
});

test("first-paint bootstrap honors an explicit choice and defaults to light without accepting arbitrary data", () => {
  for (const [cached, systemDark, expected] of [
    ["dark", false, "dark"],
    ["light", true, "light"],
    ["system", true, "dark"],
    ["system", false, "light"],
    ["invalid", true, "light"],
    [null, false, "light"],
    [null, true, "light"],
  ] as const) {
    const dataset: Record<string, string> = {};
    runInNewContext(appearanceBootstrap, {
      document: { documentElement: { dataset } },
      localStorage: { getItem: () => cached },
      matchMedia: () => ({ matches: systemDark }),
    });
    assert.equal(dataset.theme, expected);
    assert.equal(dataset.appearance, isAppearance(cached) ? cached : "light");
  }
  assert.equal(defaultAppearance, "light");
});

test("first-paint bootstrap does not break page startup when storage is blocked", () => {
  const dataset: Record<string, string> = {};
  assert.doesNotThrow(() => {
    runInNewContext(appearanceBootstrap, {
      document: { documentElement: { dataset } },
      matchMedia: () => ({ matches: false }),
      localStorage: {
        getItem() {
          throw new Error("blocked");
        },
      },
    });
  });
  assert.deepEqual(dataset, { appearance: "light", theme: "light" });
});

test("the header switch flips between explicit themes", () => {
  assert.equal(toggledAppearance("dark"), "light");
  assert.equal(toggledAppearance("light"), "dark");
});

test("the browser's bar takes each theme's screen colour, and the viewers stay dark", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  const screen = [...css.matchAll(/--ui-screen:\s*(#[0-9a-f]{6});/gi)].map((match) => match[1]);
  // The light tokens come first in globals.css, the dark ones under [data-theme="dark"].
  assert.deepEqual(screen.slice(0, 2), [themeColors.light, themeColors.dark]);
  // The page itself is drawn on that colour.
  assert.match(css, /\nbody \{[^}]*background: var\(--ui-screen\);/);
  // The installed app opens on the default theme's screen colour.
  const manifest = JSON.parse(
    readFileSync(new URL("../public/app.webmanifest", import.meta.url), "utf8"),
  );
  assert.equal(manifest.background_color, themeColors.light);
  assert.equal(manifest.theme_color, themeColors.light);
  assert.equal(themeColorFor("light", "/pocetna"), themeColors.light);
  assert.equal(themeColorFor("dark", "/"), themeColors.dark);
  assert.equal(themeColorFor("light", "/reels/89228c8a"), themeColors.dark);
  assert.equal(themeColorFor("light", "/story/89228c8a"), themeColors.dark);
  assert.equal(themeColorFor("light", "/reelsi"), themeColors.light);
});

test("first-paint bootstrap puts the theme's colour in every theme-color tag", () => {
  for (const [cached, pathname, expected] of [
    ["light", "/", themeColors.light],
    ["dark", "/", themeColors.dark],
    [null, "/pocetna", themeColors.light],
    ["light", "/reels/1", themeColors.dark],
  ] as const) {
    const tags = [{ content: "#000000" }, { content: "#000000" }];
    runInNewContext(appearanceBootstrap, {
      document: { documentElement: { dataset: {} }, querySelectorAll: () => tags },
      localStorage: { getItem: () => cached },
      location: { pathname },
      matchMedia: () => ({ matches: false }),
    });
    assert.deepEqual(
      tags.map((tag) => tag.content),
      [expected, expected],
    );
  }
});

test("Uskoro otvaramo follows the chosen theme like every page (the owner, 2026-12-11)", () => {
  assert.equal(themeColorFor("light", "/uskoro"), themeColors.light);
  assert.equal(themeColorFor("dark", "/uskoro"), themeColors.dark);
  for (const [cached, systemDark, theme] of [
    ["light", false, "light"],
    ["system", false, "light"],
    ["system", true, "dark"],
    ["dark", false, "dark"],
    [null, false, "light"],
  ] as const) {
    const dataset: Record<string, string> = {};
    const tags = [{ content: "#000000" }];
    runInNewContext(appearanceBootstrap, {
      document: { documentElement: { dataset }, querySelectorAll: () => tags },
      localStorage: { getItem: () => cached },
      location: { pathname: "/uskoro" },
      matchMedia: () => ({ matches: systemDark }),
    });
    assert.equal(dataset.theme, theme);
    assert.equal(dataset.appearance, cached ?? "light");
    assert.equal(tags[0]?.content, themeColors[theme]);
  }
  // No page is drawn dark against the choice any more: only the full-screen viewers' bar is.
  const source = readFileSync(new URL("../src/lib/appearance.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /uskoro/);
});

test("the theme switch works without the appearance provider (the designer's preview)", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../src/components/appearance/${path}`, import.meta.url), "utf8");
  const appearance = read("AppAppearance.tsx");
  // The strict hook keeps throwing for every screen that needs the provider.
  assert.match(appearance, /throw new Error\("appearance_provider_required"\)/);
  assert.match(appearance, /export function useOptionalAppAppearance\(\)/);
  const button = read("ThemeSwitch.tsx");
  assert.match(button, /useOptionalAppAppearance\(\)/);
  assert.doesNotMatch(button, /useAppAppearance\(\)/);
  // Without it only the shown theme flips; nothing is stored for the person.
  assert.match(button, /if \(!appearance\) \{\s*document\.documentElement\.dataset\.theme = next;/);
});
