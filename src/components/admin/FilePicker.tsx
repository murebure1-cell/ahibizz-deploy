"use client";

import type { ChangeEvent, Ref } from "react";
import { useT } from "../i18n/LocaleProvider";
import styles from "./file-picker.module.css";

/**
 * A file input in look B: a button and the chosen file's name. The real input stays in the page,
 * hidden only from sight, so the keyboard, the screen reader and the screen's own label keep it.
 */
export function FilePicker({
  id,
  accept,
  disabled,
  fileName,
  inputRef,
  onChange,
}: {
  id: string;
  accept: string;
  disabled?: boolean;
  /** The name the screen keeps for the chosen file; none shows that nothing is chosen. */
  fileName?: string;
  inputRef?: Ref<HTMLInputElement>;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const t = useT();
  return (
    <div className={styles.picker}>
      <input
        ref={inputRef}
        id={id}
        className={styles.input}
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={onChange}
      />
      <label htmlFor={id} className={styles.button} aria-hidden="true">
        {t("Izaberi datoteku")}
      </label>
      <span className={styles.name} dir="auto">
        {fileName || t("Nije odabrana datoteka")}
      </span>
    </div>
  );
}
