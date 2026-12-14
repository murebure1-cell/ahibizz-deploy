import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  billingFrameLanguage,
  billingPrice,
  billingThemeConfig,
  billingThemeTokens,
  eurAmount,
  packagePrice,
  payButtonText,
} from "../src/lib/billing-theme";
import { locales } from "../src/lib/i18n/locales";
import { translator } from "../src/lib/i18n/translate-catalog";

const css = readFileSync(join(import.meta.dirname, "..", "src", "app", "globals.css"), "utf8");
/** The tokens of the block that opens with this selector and defines the text colour. */
function tokens(selector: string): Map<string, string> {
  let from = 0;
  while (true) {
    const start = css.indexOf(`\n${selector} {`, from);
    assert.ok(start >= 0, `${selector}: no block defines --ui-text`);
    const block = css.slice(start, css.indexOf("\n}", start));
    from = start + 1;
    if (!/\n\s*--ui-text:/.test(block)) continue;
    return new Map(
      [...block.matchAll(/\n\s*(--[\w-]+):\s*([^;]+);/g)].map((match) => [
        match[1] ?? "",
        (match[2] ?? "").trim(),
      ]),
    );
  }
}

test("every colour sent to Dodo's frame is the value of its token, light and dark", () => {
  const config = billingThemeConfig("Plati 25,51 €");
  const keys = Object.keys(billingThemeTokens).sort();
  assert.equal(keys.length, 16);
  for (const [theme, selector] of [
    ["light", ":root"],
    ["dark", ':root[data-theme="dark"]'],
  ] as const) {
    const values = tokens(selector);
    assert.deepEqual(Object.keys(config[theme]).sort(), keys, theme);
    for (const [key, token] of Object.entries(billingThemeTokens)) {
      const value = values.get(token);
      assert.match(value ?? "", /^#[0-9a-f]{6}$/, `${theme} ${token}`);
      assert.equal(config[theme][key as keyof typeof billingThemeTokens], value, `${theme} ${key}`);
    }
  }
});

test("the session theme: radius, size, weight and the button text, and no font", () => {
  const config = billingThemeConfig("Plati Basic");
  assert.deepEqual(Object.keys(config).sort(), [
    "dark",
    "font_size",
    "font_weight",
    "light",
    "pay_button_text",
    "radius",
  ]);
  assert.equal(config.radius, "16px");
  assert.equal(config.font_size, "md");
  assert.equal(config.font_weight, "medium");
  assert.equal(config.pay_button_text, "Plati Basic");
});

test("the pay button: the amount, the retry, and Basic with free days left", () => {
  assert.equal(payButtonText("basic", false, 0), "Plati 25,56 €");
  assert.equal(payButtonText("startup", false, 0), "Plati 40,90 €");
  assert.equal(payButtonText("business", false, 0), "Plati 61,36 €");
  assert.equal(payButtonText("startup", true, 0), "Pokušaj ponovo · 40,90 €");
  // The frame is forced into the reader's language, so its button follows.
  assert.equal(payButtonText("startup", false, 0, translator("en")), "Pay 40,90 €");
  assert.equal(payButtonText("startup", true, 0, translator("de")), "Erneut versuchen · 40,90 €");
  assert.equal(payButtonText("basic", false, 12, translator("en")), "Pay for Basic");
  assert.equal(payButtonText("basic", true, 0), "Pokušaj ponovo · 25,56 €");
  assert.equal(payButtonText("basic", false, 12), "Plati Basic");
  assert.equal(payButtonText("basic", true, 12), "Plati Basic");
  for (const id of ["basic", "startup", "business"] as const)
    assert.ok(payButtonText(id, true, 0).length <= 100);
});

test("the frame's language: Croatian for Bosnian, the app's own otherwise", () => {
  assert.deepEqual(
    locales.map((locale) => [locale, billingFrameLanguage(locale)]),
    [
      ["bs", "hr"],
      ["en", "en"],
      ["de", "de"],
      ["ar", "ar"],
      ["tr", "tr"],
    ],
  );
});

test("a price is written in marks with the euros actually charged", () => {
  assert.equal(eurAmount(2551), "25,51");
  assert.equal(eurAmount(0), "0,00");
  assert.equal(billingPrice(49.9, 2551), "49,90 KM (25,51 €)");
  assert.equal(packagePrice("basic"), "50,00 KM (25,56 €)");
  assert.equal(packagePrice("business"), "120,00 KM (61,36 €)");
});
