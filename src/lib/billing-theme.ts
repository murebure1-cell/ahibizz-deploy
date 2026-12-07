import type { Locale } from "./i18n/locales";
import { type Translate, translator } from "./i18n/translate";
import {
  type PackageId,
  packageMonthlyChargeEurCents,
  packageMonthlyPrice,
  packageName,
} from "./packages";

/**
 * How Dodo's checkout frame is dressed and worded. The frame is Dodo's own page inside ours: a
 * CSS variable cannot cross into it, so the colours are the values of the tokens of
 * app/globals.css written out here, in this one file. tests/billing-theme.test.ts reads
 * globals.css and fails when a value here differs from its token.
 */
export const billingThemeTokens = {
  bg_primary: "--ui-surface",
  bg_secondary: "--ui-input",
  text_primary: "--ui-text",
  text_secondary: "--ui-text-secondary",
  text_placeholder: "--ui-muted",
  text_error: "--ui-danger",
  text_success: "--ui-success",
  border_primary: "--ui-border-strong",
  border_secondary: "--ui-border",
  button_primary: "--ui-primary",
  button_primary_hover: "--ui-primary-hover",
  button_text_primary: "--ui-on-primary",
  button_secondary: "--ui-input",
  button_secondary_hover: "--ui-border",
  button_text_secondary: "--ui-text",
  input_focus_border: "--ui-focus",
} as const;
export type BillingThemeKey = keyof typeof billingThemeTokens;
export type BillingThemeColours = Record<BillingThemeKey, string>;

const light: BillingThemeColours = {
  bg_primary: "#ffffff",
  bg_secondary: "#ffffff",
  text_primary: "#1a1f26",
  text_secondary: "#2a313b",
  text_placeholder: "#5b6470",
  text_error: "#a32020",
  text_success: "#0b6459",
  border_primary: "#bdb8ae",
  border_secondary: "#e6e3dc",
  button_primary: "#0e6b60",
  button_primary_hover: "#0a564d",
  button_text_primary: "#ffffff",
  button_secondary: "#ffffff",
  button_secondary_hover: "#e6e3dc",
  button_text_secondary: "#1a1f26",
  input_focus_border: "#0e6b60",
};
const dark: BillingThemeColours = {
  bg_primary: "#151a20",
  bg_secondary: "#191d23",
  text_primary: "#f3f5f7",
  text_secondary: "#d5dae0",
  text_placeholder: "#a7afba",
  text_error: "#ff9b9b",
  text_success: "#8eebc3",
  border_primary: "#505965",
  border_secondary: "#2a3038",
  button_primary: "#7be3b7",
  button_primary_hover: "#8eebc3",
  button_text_primary: "#08130e",
  button_secondary: "#191d23",
  button_secondary_hover: "#2a3038",
  button_text_secondary: "#f3f5f7",
  input_focus_border: "#8eebc3",
};

/** `customization.theme_config` of a checkout session. No font is sent: the frame keeps Dodo's. */
export function billingThemeConfig(payButtonText: string) {
  return {
    radius: "16px",
    font_size: "md",
    font_weight: "medium",
    pay_button_text: payButtonText,
    light: { ...light },
    dark: { ...dark },
  };
}

/** The frame's language. Dodo has no Bosnian; Croatian stands in for it. */
export function billingFrameLanguage(locale: Locale): string {
  return locale === "bs" ? "hr" : locale;
}

/** An amount in euro cents with a decimal comma and two decimals: 2551 → "25,51". */
export function eurAmount(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
/** A price in convertible marks with a decimal comma and two decimals: 49.9 → "49,90". */
export function kmAmount(value: number): string {
  return value.toFixed(2).replace(".", ",");
}
/**
 * A price wherever one is shown: "49,90 KM (25,51 €)", with non-breaking spaces before KM and €.
 * The euro part is the amount actually charged.
 */
export function billingPrice(km: number, eurCents: number): string {
  return `${kmAmount(km)} KM (${eurAmount(eurCents)} €)`;
}
export function packagePrice(id: PackageId): string {
  return billingPrice(packageMonthlyPrice(id), packageMonthlyChargeEurCents(id));
}

/**
 * The text on the pay button inside the frame: the amount on a first attempt, "Pokušaj ponovo"
 * after a declined one, and only the package name for Basic bought with free days left.
 */
export function payButtonText(
  id: PackageId,
  retry: boolean,
  trialDays: number,
  t: Translate = translator("bs"),
): string {
  if (id === "basic" && trialDays > 0) return t("Plati {name}", { name: packageName(id) });
  const amount = eurAmount(packageMonthlyChargeEurCents(id));
  // A plain space: the text is drawn by Dodo, on a button of its own.
  return retry ? t("Pokušaj ponovo · {amount} €", { amount }) : t("Plati {amount} €", { amount });
}
