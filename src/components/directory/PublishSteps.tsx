"use client";

import Image from "next/image";
import { type CSSProperties, type ReactNode, useState } from "react";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import styles from "./publish.module.css";

/**
 * Publishing a business runs in five steps: basic data, category and place are one form that
 * saves a draft; photographs and the preview follow once that draft exists. The fifth version
 * (prototype flow "dodaj", Airbnb's listing flow) groups them in three parts: what the business
 * is (steps 1 and 2), where it is and how it looks (3 and 4), and the preview (5). Each part opens
 * with a screen of its own, "Korak 1" to "Korak 3", before its first step (prototype tokUvod).
 */
export const publishSteps = 5;
const parts: readonly (readonly number[])[] = [[1, 2], [3, 4], [5]];

export type StepMove = "next" | "back";

/**
 * The top of every step: a way out and the questions about publishing, as two pills. Once the
 * draft is saved (from step 4) the way out says so, because leaving keeps it.
 */
export function PublishHead({
  step,
  onClose,
  reviewed = true,
}: {
  step: number;
  onClose: () => void;
  /** An administrator looks at the business before people see it (a member's business). */
  reviewed?: boolean;
}) {
  const t = useT();
  const [questions, setQuestions] = useState(false);
  return (
    <header className={styles.head}>
      <strong className={styles.srOnly}>
        {t("Objavi djelatnost")} · {t("Korak {step} od {total}", { step, total: publishSteps })}
      </strong>
      <button type="button" className={styles.pill} onClick={onClose}>
        {step > 3 ? t("Sačuvaj i izađi") : t("Izađi")}
      </button>
      <button type="button" className={styles.pill} onClick={() => setQuestions(true)}>
        {t("Pitanja?")}
      </button>
      <Sheet
        open={questions}
        onClose={() => setQuestions(false)}
        title={t("Šta treba za objavu?")}
        closeLabel={t("Zatvori")}
      >
        <ul className={styles.needs}>
          {[t("Naziv djelatnosti"), t("Kategorija"), t("Adresa i mjesto na mapi")].map((need) => (
            <li key={need}>
              <Icon name="check" />
              {need}
            </li>
          ))}
        </ul>
        <p className={styles.needsNote}>
          {reviewed
            ? t("Administrator pregleda objavu prije nego što postane vidljiva.")
            : t("Objava postaje vidljiva čim je objaviš.")}
        </p>
        <button
          type="button"
          className={`${styles.ink} ${styles.needsDone}`}
          onClick={() => setQuestions(false)}
        >
          {t("Razumijem")}
        </button>
      </Sheet>
    </header>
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
 * The screen that opens a part: a photograph, "Korak N", a large heading and one line (prototype
 * .tok-uvod). The photographs are the landing's own, so nothing new is loaded.
 */
export function PublishPartIntro({
  part,
  title,
  text,
  photo,
}: {
  part: number;
  title: string;
  text: string;
  photo: string;
}) {
  const t = useT();
  return (
    <div className={styles.partIntro}>
      <Image src={photo} alt="" width={720} height={540} unoptimized />
      <p className={styles.partNumber}>{t("Korak {count}", { count: part })}</p>
      {/* Focused when the part opens, so a screen reader reads where the person now is. */}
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

/**
 * How far the flow is, as three parts that fill from the reading direction's start. The screen
 * that opens a part counts as its first place, so "Korak 1" already fills a little.
 */
function PublishProgress({ step, intro }: { step: number; intro: boolean }) {
  const t = useT();
  const part = parts.findIndex((steps) => steps.includes(step));
  const fills = parts.map((steps, index) =>
    index < part
      ? 1
      : index > part
        ? 0
        : (intro ? 1 : steps.indexOf(step) + 2) / (steps.length + 1),
  );
  const done = fills.reduce((sum, fill) => sum + fill, 0);
  return (
    <div
      className={styles.progress}
      role="progressbar"
      aria-label={t("Napredak")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round((100 * done) / parts.length)}
    >
      {fills.map((fill, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: The three parts are a fixed row that never reorders.
        <i key={index}>
          <b style={{ "--fill": fill } as CSSProperties} />
        </i>
      ))}
    </div>
  );
}

/**
 * The foot of every step: the progress over the whole width, then "Nazad" as a text button at
 * the start and the way on at the end (data-kind "back" and "quiet" are text buttons, "main" is
 * the accent's last step, any other is the ink button).
 */
export function PublishBar({
  step,
  intro = false,
  children,
}: {
  step: number;
  /** The screen that opens the step's part is shown, not the step itself. */
  intro?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.bar}>
      <PublishProgress step={step} intro={intro} />
      <div className={styles.actions}>{children}</div>
    </div>
  );
}

/**
 * The step that has just come slides in from the side it was waiting on (motion.css
 * [data-step-in]); the first step on opening stays still.
 */
export function stepIn(shown: boolean, move: StepMove | undefined) {
  return shown ? move : undefined;
}

export const publishStyles = styles;
