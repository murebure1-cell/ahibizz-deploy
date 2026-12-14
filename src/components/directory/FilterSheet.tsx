"use client";

import { type ReactNode, useId } from "react";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Switch } from "../ui/Switch";
import styles from "./filter-sheet.module.css";

/**
 * The parts of the filters' sheet (the fifth version, Airbnb's filters): named sections with
 * choices as pills, switches in rows, and a foot that stays in place with "Očisti sve" and
 * "Prikaži". The results and the map fill it with the filters each of them has.
 */
export const filterSheet = styles;

export function FilterSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

export type FilterChoice = { value: string; label: string; icon?: IconName; tone?: string };

/** One choice out of several, as pills that wrap; the first stands for "all". */
export function FilterChoices({
  title,
  choices,
  value,
  onChange,
}: {
  title: string;
  choices: FilterChoice[];
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <div className={styles.choices} role="radiogroup" aria-labelledby={id}>
        {choices.map((choice) => (
          // biome-ignore lint/a11y/useSemanticElements: a pill that reads as one of several choices.
          <button
            key={choice.value}
            type="button"
            role="radio"
            className={`ui-pill ${choice.tone ?? ""}`}
            aria-checked={choice.value === value}
            onClick={() => onChange(choice.value)}
          >
            {choice.icon && <Icon name={choice.icon} />}
            <span>{choice.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** A filter that is on or off: its sign and name at the start of a row, the switch at its end. */
export function FilterSwitch({
  icon,
  label,
  checked,
  onChange,
}: {
  icon: IconName;
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the Switch inside holds the checkbox.
    <label className={styles.toggle}>
      <Icon name={icon} />
      <span>{label}</span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </label>
  );
}

/** The foot: "Očisti sve" empties the sheet's choices, "Prikaži" applies them. */
export function FilterFoot({
  onClear,
  clearDisabled,
  onShow,
}: {
  onClear: () => void;
  clearDisabled: boolean;
  /** Left out, the button submits the form the foot stands in. */
  onShow?: () => void;
}) {
  const t = useT();
  return (
    <div className={styles.foot}>
      <button type="button" className="button-link" disabled={clearDisabled} onClick={onClear}>
        {t("Očisti sve")}
      </button>
      <button
        type={onShow ? "button" : "submit"}
        className="button button-primary"
        onClick={onShow}
      >
        {t("Prikaži")}
      </button>
    </div>
  );
}
