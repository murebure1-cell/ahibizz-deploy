"use client";

import { type ReactNode, useEffect, useId, useState } from "react";
import { type Locale, localeNames } from "../../lib/i18n/locales";
import { msg } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import { chooseLocale, chosenLocale, type LanguageChoice } from "../i18n/LanguagePicker";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import styles from "./web-language.module.css";

// The device's language first, then the source language and the others, as in the prototype.
const languages: { id: Locale; note: string }[] = [
  { id: "bs", note: msg("Zadani jezik") },
  { id: "en", note: msg("Engleski") },
  { id: "de", note: msg("Njemački") },
  { id: "ar", note: msg("Arapski · piše se zdesna nalijevo") },
  { id: "tr", note: msg("Turski") },
];

/**
 * The language tiles (prototype jeziciHtml): "Automatski" and the five languages, each in its
 * own writing. A choice applies at once and is kept on this device only (LanguagePicker).
 */
export function WebLanguageChoice({ name }: { name: string }) {
  const t = useT();
  const legend = useId();
  const [value, setValue] = useState<LanguageChoice | null>(null);
  useEffect(() => setValue(chosenLocale()), []);
  const tile = (id: LanguageChoice, label: ReactNode, note: string) => (
    <label key={id} className={styles.tile}>
      <input
        type="radio"
        name={name}
        value={id}
        checked={value === id}
        disabled={value === null}
        onChange={() => {
          setValue(id);
          chooseLocale(id);
        }}
      />
      <strong>{label}</strong>
      <small>{note}</small>
      <Icon name="check" className={styles.mark} aria-hidden="true" />
    </label>
  );
  return (
    <>
      <fieldset className={styles.fieldset} aria-labelledby={legend}>
        <legend id={legend} className={styles.hidden}>
          {t("Jezik aplikacije")}
        </legend>
        <div className={styles.tiles}>
          {tile("auto", t("Automatski"), t("Jezik uređaja"))}
          {languages.map((language) =>
            tile(
              language.id,
              <span lang={language.id} dir={language.id === "ar" ? "rtl" : undefined}>
                {localeNames[language.id]}
              </span>,
              t(language.note),
            ),
          )}
        </div>
      </fieldset>
      <p className={styles.help}>{t("Izbor se pamti samo na ovom uređaju.")}</p>
    </>
  );
}

/** The language window of the web frame (the globe in the header, the footer's language). */
export function WebLanguageSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t("Jezik")} closeLabel={t("Zatvori")}>
      <div className={styles.body}>{open && <WebLanguageChoice name="jezik-prozor" />}</div>
    </Sheet>
  );
}
