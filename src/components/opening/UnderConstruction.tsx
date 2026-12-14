"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { localeNames } from "../../lib/i18n/locales";
import { closedInvitation, landingInstall } from "../../lib/landing";
import { countdownParts, dayWord, hourWord, openingSignIn, openingWhen } from "../../lib/opening";
import { AhiLogo } from "../brand/AhiLogo";
import { logoSymbol } from "../brand/logo-paths";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { WebLanguageSheet } from "../landing/WebLanguageSheet";
import { useOptionalAppPwa } from "../pwa/AppPwa";
import styles from "./under-construction.module.css";

/** The logo's symbol on its dark tile, which breathes slowly (prototype uskoro-znak). */
function PreparingMark({ label }: { label: string }) {
  return (
    <div className={styles.mark} role="img" aria-label={label}>
      <svg viewBox="210 240 150 145" aria-hidden="true">
        {logoSymbol.map((path) => (
          <path key={path.transform} transform={path.transform} d={path.d} />
        ))}
      </svg>
    </div>
  );
}

function two(value: number) {
  return String(value).padStart(2, "0");
}

/** The time left in four tiles and the day of opening, when a day is set. */
function Countdown({ opensAt, now }: { opensAt: number; now: number }) {
  const { t, locale } = useI18n();
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((opensAt - now) / 1000)));
  useEffect(() => {
    // A device's clock may be wrong; the difference to the server's is measured once.
    const ahead = now - Date.now();
    let timer = 0;
    const tick = () => {
      const seconds = Math.ceil((opensAt - (Date.now() + ahead)) / 1000);
      setLeft(Math.max(0, seconds));
      if (seconds > 0) return;
      // The day has come: this address now leads on to where the visitor was going.
      window.clearInterval(timer);
      window.location.reload();
    };
    timer = window.setInterval(tick, 250);
    tick();
    return () => window.clearInterval(timer);
  }, [opensAt, now]);

  const parts = countdownParts(left);
  const tiles = [
    { key: "days", value: parts.days, label: t(dayWord(parts.days), { count: parts.days }) },
    { key: "hours", value: parts.hours, label: t(hourWord(parts.hours), { count: parts.hours }) },
    { key: "minutes", value: parts.minutes, label: t("min") },
    { key: "seconds", value: parts.seconds, label: t("sek") },
  ];
  return (
    <>
      <div className={styles.countdown} role="timer" aria-label={t("Vrijeme do otvaranja")}>
        {tiles.map((tile) => (
          <span className={styles.tile} key={tile.key}>
            {/* A new number rises into place; the key replays that for each change. */}
            <span className={styles.number}>
              <span key={tile.value} data-tick={tile.key === "seconds" || undefined}>
                {two(tile.value)}
              </span>
            </span>
            <span className={styles.unit}>{tile.label}</span>
          </span>
        ))}
      </div>
      <p className={styles.when}>{t("Otvaramo {when}", { when: openingWhen(opensAt, locale) })}</p>
    </>
  );
}

/** Signing out from the page: the session ends and the visitor is a guest on the landing page. */
function SignOut() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signOut() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok || (await response.json()).ok !== true) throw new Error("sign-out");
      window.location.assign("/");
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className={`button ${styles.button}`}
        disabled={busy}
        aria-busy={busy || undefined}
        onClick={signOut}
      >
        <Icon name="logout" />
        {t("Odjavi se")}
      </button>
      {failed && (
        <p role="alert" className={styles.error}>
          {t("Odjava nije uspjela. Pokušaj ponovo.")}
        </p>
      )}
    </>
  );
}

/**
 * "Uskoro otvaramo": what everyone but the administration sees in place of the app until it
 * opens, as the fifth version draws it (prototype "Web i ulaz", uskoro): one calm column in the
 * middle of the screen with the logo, the symbol breathing on its tile, "U izradi", the heading
 * and one line; with a day set, the time left in four tiles and the day; with none, no clock.
 * A guest is asked to register or sign in. A signed-in person is told that her account is made
 * and that we write to her when we open, and can sign out. Under them the language, installing
 * from the browser and, for a signed-in person, how to delete the account; then the slogan. No
 * header, footer or bottom bar, and no link into the app. It follows the chosen theme like every
 * page, light by default (the owner's decision of 2026-12-11; it used to be always dark).
 */
export function UnderConstruction({
  opensAt,
  now,
  from,
  signedIn = false,
}: {
  /** The moment of opening, in milliseconds; null when no day is set. */
  opensAt: number | null;
  /** The server's clock when it drew the page; the count follows it, not the device's. */
  now: number;
  /** Where the visitor was going, to return there after signing in. */
  from: string | null;
  /** The visitor has an account and is signed in. */
  signedIn?: boolean;
}) {
  const { t, locale } = useI18n();
  const signIn = openingSignIn(from);
  // Installing from the browser stays open while closed; not in the installed app or Play edition.
  const installed = useOptionalAppPwa()?.installed ?? false;
  const [language, setLanguage] = useState(false);

  return (
    <div className={styles.screen}>
      <div className={styles.column}>
        <AhiLogo className={styles.logo} />
        <PreparingMark label={t("AhiBizz se priprema")} />
        <span className={styles.pill}>
          <span className={styles.dot} aria-hidden="true" />
          {t("U izradi")}
        </span>
        <h1 className={styles.title}>{t("Uskoro otvaramo")}</h1>
        <p className={styles.lead}>
          {signedIn
            ? t("Nalog je napravljen. Javljamo ti emailom kad otvorimo.")
            : `${t("Sređujemo zadnje detalje, da te sve dočeka kako treba.")} ${t(closedInvitation)}`}
        </p>
        {opensAt !== null && <Countdown opensAt={opensAt} now={now} />}
        <div className={styles.actions}>
          {signedIn ? (
            <SignOut />
          ) : (
            <>
              <Link
                className={`button button-primary ${styles.button}`}
                href="/registracija"
                prefetch={false}
              >
                {t("Registruj se")}
              </Link>
              <Link className={`button ${styles.button}`} href={signIn} prefetch={false}>
                {t("Prijava")}
              </Link>
            </>
          )}
        </div>
        <div className={styles.quiet}>
          <button type="button" onClick={() => setLanguage(true)}>
            <Icon name="globe" />
            <span lang={locale}>{localeNames[locale]}</span>
          </button>
          {!IS_PLAY_EDITION && !installed && (
            <Link href={landingInstall.href} prefetch={false}>
              <Icon name="download" />
              {t("Instaliraj aplikaciju")}
            </Link>
          )}
          {signedIn && (
            <Link href="/brisanje-naloga" prefetch={false}>
              <Icon name="trash" />
              {t("Brisanje naloga")}
            </Link>
          )}
        </div>
        <p className={styles.tagline}>{t("Naša mreža, naša snaga")}</p>
      </div>
      <WebLanguageSheet open={language} onClose={() => setLanguage(false)} />
    </div>
  );
}
