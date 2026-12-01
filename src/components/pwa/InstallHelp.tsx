"use client";

import { Fragment, type ReactNode } from "react";
import type { InstallWay } from "../../lib/pwa-install";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import styles from "./install-help.module.css";

const glyph = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {children}
  </svg>
);

/** Apple's Share mark: a box with an arrow out of its top. */
const share = glyph(
  <>
    <path d="M12 3v12M8 7l4-4 4 4" />
    <path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16" />
  </>,
);
const addBox = glyph(
  <>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M12 8.5v7M8.5 12h7" />
  </>,
);
const menuDots = glyph(
  <>
    <circle cx="12" cy="5.5" r="1.3" />
    <circle cx="12" cy="12" r="1.3" />
    <circle cx="12" cy="18.5" r="1.3" />
  </>,
);
const menuRow = glyph(
  <>
    <circle cx="5.5" cy="12" r="1.3" />
    <circle cx="12" cy="12" r="1.3" />
    <circle cx="18.5" cy="12" r="1.3" />
  </>,
);
const installMark = glyph(
  <>
    <rect x="3" y="4" width="18" height="13" rx="2.5" />
    <path d="M8 21h8M12 7.5v6m-2.5-2.5 2.5 2.5 2.5-2.5" />
  </>,
);
const browserMark = glyph(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.3 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.3-3.5-8.5s1.1-6.1 3.5-8.5Z" />
  </>,
);

/**
 * Where the browser offers no install dialog (iPhone, iPad, Safari, Firefox, in-app viewers),
 * "Instaliraj" opens this: one line and the exact taps, drawn. Nothing installs for the
 * visitor here; iOS has no way for a page to do it, so the sheet only shows where to tap.
 */
export function InstallHelp({
  open,
  way,
  onClose,
}: {
  open: boolean;
  way: InstallWay;
  onClose: () => void;
}) {
  const t = useT();
  const steps: Record<InstallWay, { line: string; taps: [ReactNode, string][] }> = {
    ios: {
      line: t("Dodirni Podijeli, pa Dodaj na početni ekran."),
      taps: [
        [share, t("Podijeli")],
        [addBox, t("Dodaj na početni ekran")],
      ],
    },
    "mac-safari": {
      line: t("Klikni Podijeli, pa Dodaj na Dock."),
      taps: [
        [share, t("Podijeli")],
        [addBox, t("Dodaj na Dock")],
      ],
    },
    android: {
      line: t("Otvori meni preglednika, pa Instaliraj aplikaciju."),
      taps: [
        [menuDots, t("Meni")],
        [installMark, t("Instaliraj aplikaciju")],
      ],
    },
    "in-app": {
      line: t("Ovdje se ne može instalirati. Otvori stranicu u pregledniku."),
      taps: [
        [menuRow, t("Meni")],
        [browserMark, t("Otvori u pregledniku")],
      ],
    },
    firefox: {
      line: t("Firefox na računaru ne instalira aplikacije. Otvori AhiBizz u Chromeu ili Edgeu."),
      taps: [],
    },
    desktop: {
      line: t("Klikni znak za instalaciju na kraju adresne trake."),
      taps: [[installMark, t("Instaliraj")]],
    },
  };
  const { line, taps } = steps[way];
  return (
    <Sheet open={open} onClose={onClose} title={t("Instaliraj AhiBizz")} closeLabel={t("Zatvori")}>
      <p className={styles.line}>{line}</p>
      {taps.length > 0 && (
        <div className={styles.taps}>
          {taps.map(([mark, label], index) => (
            <Fragment key={label}>
              {index > 0 && (
                <span className={styles.then} aria-hidden="true">
                  →
                </span>
              )}
              <span className={styles.tap}>
                <span className={styles.mark}>{mark}</span>
                {label}
              </span>
            </Fragment>
          ))}
        </div>
      )}
    </Sheet>
  );
}
