import type { ReactNode } from "react";
import { useT } from "../i18n/LocaleProvider";
import styles from "./publish.module.css";

/**
 * Publishing a business runs in five steps: basic data, category and place are one form that
 * saves a draft; photographs and the preview follow once that draft exists.
 */
export const publishSteps = 5;

/** The top of every step, as drawn: a way out, the name of the flow, then how far along it is. */
export function PublishHead({ step, onClose }: { step: number; onClose: () => void }) {
  const t = useT();
  const position = t("Korak {step} od {total}", { step, total: publishSteps });
  return (
    <>
      <header className={styles.head}>
        <button type="button" className={styles.close} onClick={onClose}>
          {t("Odustani")}
        </button>
        <strong>{t("Objavi djelatnost")}</strong>
      </header>
      <div className={styles.dots} role="img" aria-label={position}>
        {Array.from({ length: publishSteps }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: The marks are a fixed row that never reorders.
          <span key={index} data-done={index + 1 <= step || undefined} />
        ))}
      </div>
      <p className={styles.position} aria-hidden="true">
        {position}
      </p>
    </>
  );
}

/** What the step asks, in one heading and one line. */
export function PublishIntro({ title, text }: { title: string; text: string }) {
  return (
    <div className={styles.intro}>
      {/* Focused when its step opens, so a screen reader reads where the person now is. */}
      <h2 tabIndex={-1}>{title}</h2>
      <p>{text}</p>
    </div>
  );
}

/**
 * The place step when the map does not load: no dead end. The owner goes on with the typed
 * address; the administration sets the point on the map before the business is published.
 */
export function PublishMapNote() {
  const t = useT();
  return (
    <p className={styles.mapNote} role="status">
      {t(
        "Mapa se nije učitala. Upiši adresu i nastavi; administracija označi mjesto na mapi prije objave.",
      )}
    </p>
  );
}

/** The actions of a step, kept within reach at the bottom of the screen. */
export function PublishBar({ children }: { children: ReactNode }) {
  return <div className={styles.bar}>{children}</div>;
}

export const publishStyles = styles;
