"use client";
import { useT } from "../i18n/LocaleProvider";
import styles from "./choice-chips.module.css";

/**
 * Several choices from a fixed list as chips that switch on and off (vehicle extras, room
 * amenities). Plain checkboxes underneath: the form reads them with FormData.getAll(name).
 */
export function ChoiceChips<T extends string>({
  legend,
  name,
  options,
  labels,
  chosen,
  className = "",
}: {
  legend: string;
  name: string;
  options: readonly T[];
  labels: Record<T, string>;
  chosen: readonly T[];
  className?: string;
}) {
  const t = useT();
  return (
    <fieldset className={`${styles.chips} ${className}`}>
      <legend>{legend}</legend>
      {options.map((value) => (
        <label key={value} className={styles.chip}>
          <input
            type="checkbox"
            name={name}
            value={value}
            defaultChecked={chosen.includes(value)}
          />
          {t(labels[value])}
        </label>
      ))}
    </fieldset>
  );
}
