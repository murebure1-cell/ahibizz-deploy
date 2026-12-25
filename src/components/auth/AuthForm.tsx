"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { accountReturnPath } from "../../lib/account-return";
import { authReturnLinks } from "../../lib/auth-return";
import { homePath } from "../../lib/front-page";
import { msg } from "../../lib/i18n/translate";
import { AhiLogo } from "../brand/AhiLogo";
import { LogoPattern } from "../brand/LogoPattern";
import empty from "../empty-state.module.css";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { rich } from "../i18n/Rich";
import { BackLink } from "../ui/BackLink";
import { Row, RowGroup, RowPill, rowStyles as rows } from "../ui/Rows";
import styles from "./auth.module.css";

export type AuthMode = "sign-in" | "sign-up" | "reset-request" | "reset-password";
const text = {
  "sign-in": {
    title: msg("Dobro došao nazad."),
    intro: msg("Prijavi se i nastavi gdje si stao."),
    action: msg("Prijavi se"),
  },
  "sign-up": {
    title: msg("Napravi nalog."),
    intro: msg("Potvrdi email i odmah možeš ući."),
    action: msg("Registruj se"),
  },
  "reset-request": {
    title: msg("Zaboravljena lozinka?"),
    intro: msg("Upiši email naloga. Šaljemo ti link za novu lozinku."),
    action: msg("Pošalji link"),
  },
  "reset-password": {
    title: msg("Postavi novu lozinku."),
    intro: msg("Izaberi lozinku koju koristiš samo ovdje."),
    action: msg("Sačuvaj lozinku"),
  },
};
/** Signing in a second account on a device that already has one ("Dodaj nalog"). */
const adding = {
  title: msg("Dodaj nalog"),
  intro: msg("Prijavi se drugim nalogom. Ostaješ prijavljen i na sadašnjem."),
  action: msg("Prijava"),
};
const endpoints = {
  "sign-in": "/api/auth/sign-in/email",
  "sign-up": "/api/auth/sign-up/email",
  "reset-request": "/api/auth/request-password-reset",
  "reset-password": "/api/auth/reset-password",
};
/** The photographs of the Play app: across the top on a phone, beside the form on a wide screen. */
const covers: Partial<Record<AuthMode, string>> = {
  "sign-in": "/images/uvod/rukovanje.webp",
  "sign-up": "/images/uvod/potpis.webp",
};
/** The small title of the bar, as drawn (canvas UlazApp). */
const barTitles: Record<AuthMode, string> = {
  "sign-in": msg("Prijava"),
  "sign-up": msg("Registracija"),
  "reset-request": msg("Lozinka"),
  "reset-password": msg("Lozinka"),
};
const pendingCodes = ["ACCOUNT_PENDING_APPROVAL", "ACCOUNT_NOT_APPROVED"];
/**
 * The account exists and waits: for its email link (`confirmed` false), or for the administrator
 * (`confirmed` true), which only an account from before 2026-12-06 still does.
 */
type Waiting = { email: string; confirmed: boolean };

function errorText(code: unknown) {
  if (typeof code === "string" && pendingCodes.includes(code))
    return msg("Tvoj nalog čeka odobrenje. Javit ćemo ti emailom čim bude odobren.");
  if (code === "ACCOUNT_SUSPENDED") return msg("Nalog trenutno nije aktivan. Obrati se podršci.");
  if (code === "EMAIL_NOT_VERIFIED")
    return msg("Prvo potvrdi email putem linka koji smo ti poslali.");
  if (code === "INVALID_EMAIL_OR_PASSWORD") return msg("Email ili lozinka nisu ispravni.");
  if (code === "INVALID_TOKEN" || code === "TOKEN_EXPIRED")
    return msg("Link više nije važeći. Zatraži novi.");
  if (code === "RATE_LIMITED") return msg("Pokušaj ponovo za nekoliko minuta.");
  return msg("Zahtjev nije uspio. Pokušaj ponovo.");
}

/** Codes Better Auth appends to the Google error return (?google=1&error=...). */
function googleErrorText(code: string) {
  const normalized = code.toUpperCase();
  if (["ACCOUNT_PENDING_APPROVAL", "ACCOUNT_SUSPENDED", "EMAIL_NOT_VERIFIED"].includes(normalized))
    return errorText(normalized);
  if (normalized === "ACCOUNT_NOT_LINKED")
    return msg(
      "Ovaj email već ima nalog koji još nije potvrđen. Potvrdi email preko linka, pa nastavi s Googleom.",
    );
  if (normalized === "ACCESS_DENIED") return msg("Prijava preko Googlea je prekinuta.");
  return msg("Prijava preko Googlea nije uspjela. Pokušaj ponovo.");
}

/** Google's four-colour mark, as its sign-in branding asks. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export function AuthForm({
  mode,
  available,
  token,
  verified = false,
  verificationError = false,
  returnTo,
  google = false,
  googleError,
  addAccount = false,
  closed = false,
}: {
  mode: AuthMode;
  available: boolean;
  token?: string;
  verified?: boolean;
  verificationError?: boolean;
  returnTo?: string;
  /** Show "Nastavi s Googleom"; only when the server has a Google client configured. */
  google?: boolean;
  /** Error code from a failed Google return, shown when the page opens. */
  googleError?: string;
  /** The device already has a signed-in account; this sign-in adds another beside it. */
  addAccount?: boolean;
  /** The app is closed until the opening: nothing here leads into it. */
  closed?: boolean;
}) {
  const t = useT();
  const googlePending = googleError?.toUpperCase() === "ACCOUNT_PENDING_APPROVAL";
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [error, setError] = useState(() =>
    googleError && !googlePending ? t(googleErrorText(googleError)) : "",
  );
  const [termsAccepted, setTermsAccepted] = useState(false);
  // The checkbox is named by its visible sentence; the links inside the label do not name it.
  const termsId = useId();
  const [complete, setComplete] = useState(false);
  const [visible, setVisible] = useState(false);
  const passwordField = useRef<HTMLInputElement>(null);
  const repeatField = useRef<HTMLInputElement>(null);
  const [verificationEmail, setVerificationEmail] = useState("");
  const [verificationSent, setVerificationSent] = useState(false);
  // A sign-in that is refused for approval ends on the waiting screen; a confirmed email link
  // opens the sign-in form, since a new account is active once its address is confirmed.
  const [waiting, setWaiting] = useState<Waiting | null>(() =>
    googlePending ? { email: "", confirmed: true } : null,
  );
  const hasPassword =
    mode === "sign-in" || mode === "sign-up" || (mode === "reset-password" && Boolean(token));
  const copy = addAccount && mode === "sign-in" ? adding : text[mode];
  // Before the opening a confirmed account does not enter yet, so the form does not say it does.
  const intro =
    closed && mode === "sign-up"
      ? msg("Otvaramo uskoro. Javljamo ti emailom kad otvorimo.")
      : copy.intro;
  const links = authReturnLinks(returnTo);
  const photo = waiting ? undefined : covers[mode];
  const home = closed ? "/" : homePath;
  function suggestPassword() {
    if (!passwordField.current) return;
    // A 32-character alphabet avoids both ambiguous characters and modulo bias.
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const groups = Array.from({ length: 4 }, () => {
      const bytes = crypto.getRandomValues(new Uint8Array(5));
      return Array.from(bytes, (byte) => alphabet.charAt(byte % alphabet.length)).join("");
    });
    passwordField.current.value = groups.join("-");
    if (repeatField.current) repeatField.current.value = passwordField.current.value;
    setVisible(true);
    passwordField.current.focus();
    passwordField.current.select();
  }
  async function startGoogle() {
    if (busy || !available) return;
    setBusy(true);
    setError("");
    try {
      const back = new URLSearchParams({ google: "1" });
      if (returnTo) back.set("nastavi", returnTo);
      const response = await fetch("/api/auth/sign-in/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "google",
          callbackURL: accountReturnPath(returnTo),
          errorCallbackURL: `/prijava?${back}`,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || typeof result?.url !== "string") {
        setError(t(errorText(response.status === 429 ? "RATE_LIMITED" : result?.code)));
        setBusy(false);
        return;
      }
      // Leaving for Google's own page; the button stays busy until the browser navigates.
      window.location.assign(result.url);
    } catch {
      setError(t("Prijava preko Googlea nije uspjela. Pokušaj ponovo."));
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !available) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email") || "").trim();
    const password = String(fields.get("password") || "");
    if (mode === "reset-password" && password !== String(fields.get("repeat") || "")) {
      setError(t("Lozinke se ne podudaraju."));
      return;
    }
    const name = String(fields.get("name") || "").trim();
    // The field itself takes spaces for a name.
    if (mode === "sign-up" && !name) {
      setError(t("Upiši ime i prezime."));
      return;
    }
    let body: Record<string, unknown> = { email };
    if (mode === "sign-in") body = { email, password, rememberMe: fields.get("remember") === "on" };
    if (mode === "sign-up")
      body = {
        name,
        email,
        password,
        callbackURL: links.verification,
      };
    if (mode === "reset-request") body = { email, redirectTo: "/nova-lozinka" };
    if (mode === "reset-password") body = { newPassword: password, token };
    setBusy(true);
    setError("");
    setVerificationEmail("");
    setVerificationSent(false);
    try {
      const response = await fetch(endpoints[mode], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: "same-origin",
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) {
        if (mode === "sign-in" && pendingCodes.includes(result.code)) {
          setWaiting({ email, confirmed: true });
          return;
        }
        if (mode === "sign-in" && result.code === "EMAIL_NOT_VERIFIED") setVerificationEmail(email);
        setError(
          response.status === 503
            ? t("Prijave trenutno nisu dostupne. Pokušaj kasnije.")
            : t(errorText(response.status === 429 ? "RATE_LIMITED" : result.code)),
        );
        return;
      }
      if (mode === "sign-in") {
        window.location.assign(accountReturnPath(returnTo));
        return;
      }
      if (mode === "sign-up") {
        setVerificationEmail(email);
        setWaiting({ email, confirmed: false });
        return;
      }
      setComplete(true);
    } catch {
      setError(t("Veza je prekinuta. Provjeri internet i pokušaj ponovo."));
    } finally {
      setBusy(false);
    }
  }
  async function resendVerification() {
    if (busy || !verificationEmail || !available) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/send-verification-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: verificationEmail, callbackURL: links.verification }),
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) {
        setError(t(errorText(response.status === 429 ? "RATE_LIMITED" : result.code)));
        return;
      }
      setVerificationSent(true);
      setVerificationEmail("");
    } catch {
      setError(t("Poruka nije poslana. Pokušaj ponovo."));
    } finally {
      setBusy(false);
    }
  }
  const verificationFeedback = (
    <>
      {verificationSent && (
        <p role="status" className={styles.notice}>
          {t("Provjeri email za novi link potvrde.")}
        </p>
      )}
      {verificationEmail && (
        <button
          type="button"
          className={styles.resend}
          disabled={busy}
          onClick={resendVerification}
        >
          {t("Pošalji novu potvrdu emaila")}
        </button>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </>
  );
  // The bar as drawn (canvas UlazApp): the way back with its name, the small title in the middle
  // once the large one has scrolled under it.
  const backHref = mode === "sign-in" && !waiting ? home : links.login;
  const backLabel = mode === "sign-in" && !waiting ? t("Početna") : t("Prijava");
  const bar = (
    <header className={`${rows.bar} ${styles.bar}`}>
      {waiting && mode === "sign-in" ? (
        <button
          type="button"
          className={`${rows.back} ${styles.barButton}`}
          onClick={() => setWaiting(null)}
        >
          <Icon name="chevron" />
          <span className={rows.backText}>{backLabel}</span>
        </button>
      ) : (
        <BackLink href={backHref} className={rows.back}>
          <Icon name="chevron" />
          <span className={rows.backText}>{backLabel}</span>
        </BackLink>
      )}
      <span className={rows.small} aria-hidden="true">
        {t(addAccount && mode === "sign-in" ? adding.title : barTitles[mode])}
      </span>
    </header>
  );
  const googleBlock = google && !complete && (mode === "sign-in" || mode === "sign-up") && (
    <div className={styles.social}>
      <button
        type="button"
        className={styles.google}
        onClick={startGoogle}
        disabled={!ready || !available || busy || (mode === "sign-up" && !termsAccepted)}
      >
        <GoogleMark />
        {t("Nastavi s Googleom")}
      </button>
      <p className={styles.socialNote}>
        {mode === "sign-up"
          ? termsAccepted
            ? t("Nalog napravljen preko Googlea je odmah aktivan.")
            : t("Za Google prvo označi da imaš najmanje 18 godina i prihvataš pravila.")
          : rich(
              t(
                "Nastavkom preko Googlea potvrđuješ da imaš najmanje 18 godina i prihvataš {rules} i {privacy}.",
              ),
              {
                rules: <Link href="/pravila-zajednice">{t("pravila zajednice")}</Link>,
                privacy: <Link href="/privatnost">{t("privatnost na AhiBizzu")}</Link>,
              },
            )}
      </p>
      <p className={styles.divider}>
        <span>{t("ili emailom")}</span>
      </p>
    </div>
  );
  return (
    <main id="glavni-sadrzaj" className={styles.page} data-photo={photo && mode}>
      <section className={styles.card} aria-labelledby="auth-heading" data-design="auth-form">
        {photo && (
          <span
            className={styles.photo}
            style={{ backgroundImage: `url(${photo})` }}
            aria-hidden="true"
          />
        )}
        {bar}
        {waiting ? (
          <>
            <div className={styles.done}>
              <span className={empty.icon}>
                <Icon name={waiting.confirmed ? "clock" : "mail"} />
              </span>
              <h1 id="auth-heading">
                {waiting.confirmed ? t("Nalog čeka odobrenje") : t("Provjeri svoj email.")}
              </h1>
              <p>
                {!waiting.confirmed
                  ? t(
                      "Otvori link koji smo ti poslali na email. Čim potvrdiš adresu, možeš se prijaviti.",
                    )
                  : waiting.email
                    ? t(
                        "Tvoj nalog je iz vremena kad smo naloge odobravali ručno. Javit ćemo ti na {email} čim bude odobren.",
                        { email: waiting.email },
                      )
                    : t(
                        "Tvoj nalog je iz vremena kad smo naloge odobravali ručno. Javit ćemo ti emailom čim bude odobren.",
                      )}
              </p>
            </div>
            <RowGroup title={t("Registracija je poslana")}>
              {waiting.confirmed ? (
                <>
                  <Row
                    icon="mail"
                    title={t("Email je potvrđen")}
                    sub={waiting.email || undefined}
                    end={<RowPill kind="ok">{t("Završeno")}</RowPill>}
                  />
                  <Row
                    icon="shield"
                    title={t("Odobrenje administratora")}
                    end={<RowPill kind="wait">{t("U toku")}</RowPill>}
                  />
                </>
              ) : (
                <Row
                  icon="mail"
                  title={t("Potvrda emaila")}
                  sub={waiting.email || undefined}
                  end={<RowPill kind="wait">{t("Čeka te")}</RowPill>}
                />
              )}
            </RowGroup>
            <div className={styles.after}>
              {closed ? (
                <p className={styles.hint}>
                  {t("Otvaramo uskoro. Javljamo ti emailom kad otvorimo.")}
                </p>
              ) : (
                <Link href="/pretraga" className={styles.submit}>
                  {t("Razgledaj djelatnosti")}
                </Link>
              )}
              {!waiting.confirmed && verificationFeedback}
              <Link href="/pomoc" className={styles.quiet}>
                {t("Piši podršci")}
              </Link>
            </div>
          </>
        ) : (
          <>
            {mode === "sign-in" && (
              <Link href={home} className={styles.logo} aria-label={t("Početna")} data-press>
                <AhiLogo decorative loading={busy} />
              </Link>
            )}
            {!complete && (
              <div className={styles.head}>
                {!photo && (
                  <span className={`${empty.icon} ${styles.sign}`}>
                    <Icon name="key" />
                  </span>
                )}
                <h1 id="auth-heading">{t(copy.title)}</h1>
                <p className={styles.intro}>{t(intro)}</p>
              </div>
            )}
            <div className={styles.body}>
              {!available && <p className={styles.notice}>{t("Prijave još nisu otvorene.")}</p>}
              {verified && (
                <p className={styles.notice}>{t("Email je potvrđen. Možeš se prijaviti.")}</p>
              )}
              {verificationError && (
                <p className={styles.notice}>
                  {t("Link za potvrdu nije važeći. Zatraži novu potvrdu pri prijavi.")}
                </p>
              )}
              {mode === "reset-password" && !token && (
                <p className={styles.notice}>
                  {t("Link nije važeći.")}{" "}
                  <Link href="/zaboravljena-lozinka">{t("Zatraži novi link.")}</Link>
                </p>
              )}
              {googleBlock}
              {complete ? (
                <div className={styles.done} role="status">
                  <span className={empty.icon}>
                    <Icon name={mode === "reset-password" ? "check" : "mail"} />
                  </span>
                  <h1 id="auth-heading">
                    {mode === "reset-password"
                      ? t("Lozinka je promijenjena.")
                      : t("Provjeri svoj email.")}
                  </h1>
                  <p>
                    {mode === "reset-request"
                      ? t("Ako nalog postoji, stići će ti link za novu lozinku.")
                      : t("Sada se možeš prijaviti.")}
                  </p>
                  <Link href={links.login} className={styles.submit} data-design="auth-submit">
                    {t("Na prijavu")}
                  </Link>
                </div>
              ) : (
                <form method="post" action={endpoints[mode]} onSubmit={submit}>
                  <div className={styles.fields}>
                    {mode === "sign-up" && (
                      <label>
                        <span>{t("Ime i prezime")}</span>
                        <input
                          name="name"
                          placeholder={t("Ime i prezime")}
                          autoComplete="name"
                          enterKeyHint="next"
                          required
                          minLength={2}
                          maxLength={80}
                          disabled={!available || busy}
                        />
                      </label>
                    )}
                    {mode !== "reset-password" && (
                      <label>
                        <span>{t("Email")}</span>
                        {/* Signing in also takes the administration's name ("administrator"). */}
                        <input
                          name="email"
                          placeholder={t("ime@primjer.ba")}
                          type={mode === "sign-in" ? "text" : "email"}
                          autoCapitalize="none"
                          spellCheck={false}
                          inputMode="email"
                          autoComplete="username"
                          enterKeyHint={mode === "reset-request" ? "send" : "next"}
                          required
                          maxLength={254}
                          disabled={!available || busy}
                        />
                      </label>
                    )}
                    {hasPassword && (
                      <label>
                        <span>{mode === "reset-password" ? t("Nova lozinka") : t("Lozinka")}</span>
                        <span className={styles.password}>
                          <input
                            name="password"
                            placeholder={
                              mode === "sign-in" ? t("Lozinka") : t("Najmanje 12 znakova")
                            }
                            ref={passwordField}
                            type={visible ? "text" : "password"}
                            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                            enterKeyHint={mode === "sign-in" ? "go" : "next"}
                            required
                            minLength={mode === "sign-in" ? 1 : 12}
                            maxLength={128}
                            aria-describedby={mode !== "sign-in" ? "lozinka-uputa" : undefined}
                            disabled={!available || busy}
                          />
                          <button
                            type="button"
                            aria-label={t("Prikaži lozinku")}
                            aria-pressed={visible}
                            onClick={() => setVisible(!visible)}
                            disabled={!available || busy}
                          >
                            <Icon name="eye" />
                          </button>
                        </span>
                      </label>
                    )}
                    {mode === "reset-password" && token && (
                      <label>
                        <span>{t("Ponovi lozinku")}</span>
                        <input
                          name="repeat"
                          placeholder={t("Ponovi lozinku")}
                          ref={repeatField}
                          type={visible ? "text" : "password"}
                          autoComplete="new-password"
                          enterKeyHint="go"
                          required
                          minLength={12}
                          maxLength={128}
                          disabled={!available || busy}
                        />
                      </label>
                    )}
                  </div>
                  {hasPassword && mode !== "sign-in" && (
                    <div className={styles.under}>
                      <small id="lozinka-uputa">{t("Najmanje 12 znakova.")}</small>
                      <button
                        type="button"
                        className={styles.suggestion}
                        onClick={suggestPassword}
                        disabled={!ready || !available || busy}
                      >
                        {t("Predloži jaku lozinku")}
                      </button>
                    </div>
                  )}
                  {mode === "sign-in" && (
                    <div className={styles.options}>
                      <label className={styles.remember}>
                        <input
                          name="remember"
                          type="checkbox"
                          defaultChecked
                          disabled={!available || busy}
                        />
                        {t("Zapamti prijavu")}
                      </label>
                      <Link href="/zaboravljena-lozinka">{t("Zaboravljena lozinka?")}</Link>
                    </div>
                  )}
                  {verificationFeedback}
                  {mode === "sign-up" && (
                    <label className={styles.terms}>
                      <input
                        name="terms"
                        type="checkbox"
                        aria-labelledby={termsId}
                        required
                        disabled={!available || busy}
                        checked={termsAccepted}
                        onChange={(event) => setTermsAccepted(event.target.checked)}
                      />
                      <span id={termsId}>
                        {rich(t("Imam najmanje 18 godina i prihvatam {rules} i {privacy}."), {
                          rules: <Link href="/pravila-zajednice">{t("pravila zajednice")}</Link>,
                          privacy: <Link href="/privatnost">{t("privatnost na AhiBizzu")}</Link>,
                        })}
                      </span>
                    </label>
                  )}
                  <button
                    className={styles.submit}
                    data-design="auth-submit"
                    disabled={!ready || !available || busy || (mode === "reset-password" && !token)}
                    type="submit"
                  >
                    {busy ? t("Trenutak…") : t(copy.action)}
                  </button>
                  {mode === "reset-request" && (
                    <>
                      <p className={styles.hint}>
                        {t(
                          "Ako poruka ne stigne, provjeri neželjenu poštu i da li je adresa tačno unesena.",
                        )}
                      </p>
                      <Link href={links.login} className={styles.quiet}>
                        {t("Nazad na prijavu")}
                      </Link>
                    </>
                  )}
                </form>
              )}
              {!complete && (mode === "sign-in" || mode === "sign-up") && (
                <div className={styles.switch}>
                  {mode === "sign-in" ? (
                    <>
                      <p>
                        {t("Nemaš nalog?")}{" "}
                        <Link href={links.registration}>{t("Registruj se")}</Link>
                      </p>
                      <small>{t("Nalog je aktivan čim potvrdiš email.")}</small>
                    </>
                  ) : (
                    <p>
                      {rich(t("Već imaš nalog? {link}"), {
                        link: <Link href={links.login}>{t("Prijavi se")}</Link>,
                      })}
                    </p>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </section>
      <aside
        className={styles.story}
        aria-hidden="true"
        style={photo ? { backgroundImage: `url(${photo})` } : undefined}
      >
        {/* The calm panel without a photograph carries the slowly drifting logo pattern,
            fading out before the words at its foot (LogoAnimStanja). */}
        {!photo && <LogoPattern tone="ink" fade="bottom" />}
        <span>{rich(t("Posao počinje\ndobrim vezama."))}</span>
        <i>ahibizz.</i>
      </aside>
    </main>
  );
}
