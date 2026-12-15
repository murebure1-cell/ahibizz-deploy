"use client";

import type { ReactNode } from "react";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { rowStyles } from "../ui/Rows";
import pay from "./pay.module.css";

/** Glyphs of the payment drawing that the shared icon set does not have (canvas NaplataApp). */
export const glyphs = {
  coin: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z",
  megaphone: "M4 10v4h3l8 4V6L7 10zM18 9.5a3.5 3.5 0 0 1 0 5M7 14l1.5 5h2.5l-1-4.5",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  store:
    "M4 9l1.5-5h13L20 9M4 9h16v11H4zM4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M10 20v-5h4v5",
  alert: "M12 3l10 18H2zM12 10v5M12 18h.01",
  pin: "M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  search: "M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20 20l-4-4",
} as const;

export function Glyph({ name, className }: { name: keyof typeof glyphs; className?: string }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={glyphs[name]} />
    </svg>
  );
}

/**
 * The bar of a step inside one screen (paying for a pack, switching a place on): like ScreenBar,
 * but its way back is a button that closes the step instead of a link.
 */
export function StepBar({
  title,
  backLabel,
  onBack,
  children,
}: {
  title: string;
  backLabel: string;
  onBack: () => void;
  children?: ReactNode;
}) {
  return (
    <>
      <header className={rowStyles.bar} data-screen-bar="">
        <button type="button" className={rowStyles.back} onClick={onBack}>
          <Icon name="chevron" />
          <span className={rowStyles.backText}>{backLabel}</span>
        </button>
        <span className={rowStyles.small} aria-hidden="true">
          {title}
        </span>
        {children}
      </header>
      <h1 className={rowStyles.large}>{title}</h1>
    </>
  );
}

/** "Sigurno plaćanje" with a lock, at the end of the bar. */
export function Secure() {
  const t = useT();
  return (
    <span className={pay.secure}>
      <Icon name="lock" aria-hidden="true" />
      {t("Sigurno plaćanje")}
    </span>
  );
}

/** The card around Dodo's frame: "Kartica" and "Dodo Payments" above it. */
export function FrameCard({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <section className={pay.card} aria-label={t("Plaćanje karticom, okvir Dodo Payments")}>
      <div className={pay.frameHead}>
        <strong>
          <Icon name="card" aria-hidden="true" />
          {t("Kartica")}
        </strong>
        <span className={pay.secure}>
          <Icon name="lock" aria-hidden="true" />
          Dodo Payments
        </span>
      </div>
      {children}
    </section>
  );
}

/**
 * The bar of a result screen: no way back, only the small title once the page scrolls, as drawn.
 * Standing as a screen bar, it also takes the site header's place on the phone.
 */
export function ResultBar({ title }: { title: string }) {
  return (
    <header className={rowStyles.bar} data-screen-bar="">
      <span />
      <span className={rowStyles.small} aria-hidden="true">
        {title}
      </span>
    </header>
  );
}
