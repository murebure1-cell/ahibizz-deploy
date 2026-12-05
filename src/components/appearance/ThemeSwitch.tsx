"use client";

import { saveAccountAppearance } from "../../lib/account-settings";
import { toggledAppearance } from "../../lib/appearance";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { useOptionalAppAppearance } from "./AppAppearance";
import styles from "./theme-switch.module.css";

/**
 * The round moon/sun button in the landing and app headers: a moon in the dark theme, a sun in
 * the light one. It picks the other theme explicitly, keeps it on this device like the settings
 * screen does (no flash on reload, lib/appearance.ts) and, for a signed-in account, saves it on
 * the account too. Both icons are drawn and the theme on <html> shows one, so the right icon is
 * there before any script runs.
 */
export function ThemeSwitch({
  account = false,
  className,
}: {
  account?: boolean;
  className?: string;
}) {
  const t = useT();
  // Without the provider (the designer's preview frame) the button only flips what is shown:
  // the stored choice belongs to the person, not to the preview.
  const appearance = useOptionalAppAppearance();
  return (
    <button
      type="button"
      className={`${styles.switch}${className ? ` ${className}` : ""}`}
      aria-label={t("Promijeni temu")}
      data-design="theme-switch"
      onClick={() => {
        // The theme on <html> is what the person sees, also before the provider has read it.
        const shown = document.documentElement.dataset.theme === "light" ? "light" : "dark";
        const next = toggledAppearance(shown);
        if (!appearance) {
          document.documentElement.dataset.theme = next;
          return;
        }
        appearance.setAppearance(next);
        if (account) void saveAccountAppearance(next);
      }}
    >
      <Icon name="moon" className={styles.moon} />
      <Icon name="sun" className={styles.sun} />
    </button>
  );
}
