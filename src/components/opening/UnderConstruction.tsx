"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { closedInvitation, landingInstall } from "../../lib/landing";
import { countdownParts, dayWord, hourWord, openingSignIn, openingWhen } from "../../lib/opening";
import { AhiLogo } from "../brand/AhiLogo";
import { logoSymbol, logoSymbolBody } from "../brand/logo-paths";
import { LanguagePicker } from "../i18n/LanguagePicker";
import { useI18n } from "../i18n/LocaleProvider";
import { LogoPattern } from "../landing/LogoPattern";
import { useOptionalAppPwa } from "../pwa/AppPwa";
import styles from "./under-construction.module.css";

/** The round hole in the corner of the symbol, in the logo's own units: its centre and radius. */
const hole = { x: 245.34, y: 288.81, r: 13.3 };

/**
 * The symbol with the loading light running along its edge, and the gold coin practising its
 * jump into the hole: two small hops, the jump, a moment in its place, and back down. It stays
 * there on the day of opening.
 */
function PreparingMark({ label }: { label: string }) {
  return (
    <svg className={styles.mark} viewBox="197 240 174 184" role="img" aria-label={label}>
      {logoSymbol.map((path) => (
        <path key={path.transform} transform={path.transform} d={path.d} fill="currentColor" />
      ))}
      <path
        className={`${styles.beam} ${styles.glow}`}
        pathLength={1}
        transform={logoSymbolBody.transform}
        d={logoSymbolBody.d}
        strokeWidth={8}
      />
      <path
        className={styles.beam}
        pathLength={1}
        transform={logoSymbolBody.transform}
        d={logoSymbolBody.d}
        strokeWidth={3}
      />
      <path className={styles.ground} d="M219.34 417.04H271.34" />
      <g className={styles.coin}>
        <g className={styles.squash}>
          <circle cx={hole.x} cy={hole.y} r={hole.r} fill="#e8c068" />
          <circle cx={hole.x} cy={hole.y} r="9.31" fill="none" stroke="#b8872b" strokeWidth="1.5" />
          <path
            d="M238.94 286.61a7.4 7.4 0 0 1 5.6-5.4"
            fill="none"
            stroke="#fff1c4"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </g>
      </g>
    </svg>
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
      <button type="button" className={`button ${styles.second}`} disabled={busy} onClick={signOut}>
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
 * opens. The logo, the symbol being prepared and a line of text; with a day set, the time left
 * in four tiles and the day; with none, no clock at all. A guest is asked to register or sign
 * in. A signed-in person is told that her account is made and that we write to her when we
 * open, and can sign out, choose the language and find how to delete the account. The page is
 * always drawn on the dark palette (pageTheme in lib/appearance.ts), over the landing hero's
 * logo pattern.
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
  const { t } = useI18n();
  const signIn = openingSignIn(from);
  // Installing from the browser stays open while closed; not in the installed app or Play edition.
  const installed = useOptionalAppPwa()?.installed ?? false;

  return (
    <div className={styles.backdrop}>
      {/* The landing hero's drifting logo pattern; the column stands on the plain page colour. */}
      <LogoPattern />
      <span className={styles.fade} aria-hidden="true" />
      <div className={styles.screen}>
        <AhiLogo className={styles.logo} />
        <div className={styles.stage}>
          <PreparingMark label={t("AhiBizz se priprema")} />
        </div>
        <span className={styles.pill}>{t("U izradi")}</span>
        <h1>{t("Uskoro otvaramo")}</h1>
        <p className={styles.lead}>
          {signedIn
            ? t("Nalog je napravljen. Javljamo ti emailom kad otvorimo.")
            : t("Sređujemo zadnje detalje, da te sve dočeka kako treba.")}
        </p>
        {opensAt !== null && <Countdown opensAt={opensAt} now={now} />}
        {!signedIn && <p className={styles.invitation}>{t(closedInvitation)}</p>}
        <div className={styles.actions}>
          {signedIn ? (
            <SignOut />
          ) : (
            <>
              <Link className="button button-primary" href="/registracija" prefetch={false}>
                {t("Registruj se")}
              </Link>
              <Link className={`button ${styles.second}`} href={signIn} prefetch={false}>
                {t("Prijava")}
              </Link>
            </>
          )}
        </div>
        <span className={styles.space} />
        <p className={styles.tagline}>{t("Naša mreža, naša snaga")}.</p>
        <LanguagePicker className={styles.language} />
        {!IS_PLAY_EDITION && !installed && (
          <Link className={styles.quiet} href={landingInstall.href} prefetch={false}>
            {t("Instaliraj aplikaciju")}
          </Link>
        )}
        {signedIn && (
          <Link className={styles.quiet} href="/brisanje-naloga" prefetch={false}>
            {t("Brisanje naloga")}
          </Link>
        )}
      </div>
    </div>
  );
}
