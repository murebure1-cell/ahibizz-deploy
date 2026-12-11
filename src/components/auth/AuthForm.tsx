"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { accountReturnPath } from "../../lib/account-return";
import { authReturnLinks } from "../../lib/auth-return";
import { msg } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { rich } from "../i18n/Rich";
import styles from "./auth.module.css";

export type AuthMode = "sign-in" | "sign-up" | "reset-request" | "reset-password";
const text = {
  "sign-in": {
    title: msg("Lijepo te je opet vidjeti."),
    intro: msg("Prijavi se u svoj AhiBizz."),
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
/** The window's own title in its bar, as on the prototype's pages (prozor-glava). */
const barTitles: Record<AuthMode, string> = {
  "sign-in": msg("Prijava"),
  "sign-up": msg("Registracija"),
  "reset-request": msg("Zaboravljena lozinka"),
  "reset-password": msg("Nova lozinka"),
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
  const fieldId = useId();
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
  const copy = addAccount && mode === "sign-in" ? adding : text[mode];
  // Before the opening a confirmed account does not enter yet, so the form does not say it does.
  const intro =
    closed && mode === "sign-up"
      ? msg("Otvaramo uskoro. Javljamo ti emailom kad otvorimo.")
      : copy.intro;
  const links = authReturnLinks(returnTo);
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
    let body: Record<string, unknown> = { email };
    if (mode === "sign-in") body = { email, password, rememberMe: fields.get("remember") === "on" };
    if (mode === "sign-up")
      body = {
        name: String(fields.get("name") || "").trim(),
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
  // The label floats over its field like the prototype's; `for` ties it to the input.
  const field = (name: string, label: string, input: ReactNode, extra?: ReactNode) => (
    <div className={styles.field} data-with-button={extra ? "" : undefined}>
      {input}
      <label className={styles.fieldLabel} htmlFor={`${fieldId}-${name}`}>
        {label}
      </label>
      {extra}
    </div>
  );
  const disabled = !available || busy;
  const showButton = (
    <button
      type="button"
      className={styles.fieldButton}
      aria-pressed={visible}
      onClick={() => setVisible(!visible)}
      disabled={disabled}
    >
      {visible ? t("Sakrij") : t("Prikaži")}
    </button>
  );
  const emailInput = (
    // Signing in also takes the administration's name ("administrator").
    <input
      id={`${fieldId}-email`}
      name="email"
      type={mode === "sign-in" ? "text" : "email"}
      placeholder=" "
      autoCapitalize="none"
      spellCheck={false}
      inputMode="email"
      autoComplete="username"
      enterKeyHint={mode === "reset-request" ? "send" : "next"}
      required
      maxLength={254}
      disabled={disabled}
    />
  );
  const passwordInput = (
    <input
      id={`${fieldId}-password`}
      name="password"
      ref={passwordField}
      type={visible ? "text" : "password"}
      placeholder=" "
      autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
      enterKeyHint={mode === "sign-in" ? "go" : "next"}
      required
      minLength={mode === "sign-in" ? 1 : 12}
      maxLength={128}
      aria-describedby={mode !== "sign-in" ? "lozinka-uputa" : undefined}
      disabled={disabled}
    />
  );
  const suggestion = (
    <button
      type="button"
      className={styles.link}
      onClick={suggestPassword}
      disabled={!ready || disabled}
    >
      <Icon name="key" />
      {t("Predloži jaku lozinku")}
    </button>
  );
  const notice = (message: string, tone?: "error" | "ok") => (
    <p className={styles.notice} data-tone={tone} role={tone === "error" ? "alert" : "status"}>
      <Icon name={tone === "error" ? "warning" : tone === "ok" ? "check" : "info"} />
      <span>{message}</span>
    </p>
  );
  const terms = (
    <label className={styles.check}>
      <input
        name="terms"
        type="checkbox"
        aria-labelledby={termsId}
        required
        disabled={disabled}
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
  );
  const submitButton = (
    <button
      className={`button button-primary button-block ${styles.submit}`}
      data-design="auth-submit"
      disabled={!ready || disabled || (mode === "reset-password" && !token)}
      aria-busy={busy || undefined}
      type="submit"
    >
      {busy ? (
        <>
          <span className={styles.dots} aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className={styles.hidden}>{t("Trenutak…")}</span>
        </>
      ) : (
        t(copy.action)
      )}
    </button>
  );
  const mark = (icon: "mail" | "check" | "clock", wait = false) => (
    <span className={styles.mark} data-tone={wait ? "wait" : undefined} aria-hidden="true">
      <Icon name={icon} />
    </span>
  );
  const done = (
    <span className={styles.stepDone} role="img" aria-label={t("Poslano")}>
      <Icon name="check" />
    </span>
  );
  // The window's way back: only the password request has one, to the sign-in (as drawn).
  const back =
    mode === "reset-request" && !waiting ? (
      <Link href={links.login} className={styles.round} aria-label={t("Nazad")}>
        <Icon name="chevron" data-icon="chevron" className={styles.backIcon} />
      </Link>
    ) : (
      <span />
    );
  const barTitle = waiting
    ? waiting.confirmed
      ? t("Prijava")
      : t("Registracija")
    : t(barTitles[mode]);
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <section className={styles.card} aria-labelledby="auth-heading" data-design="auth-form">
        <div className={styles.bar}>
          {back}
          <h1 className={styles.barTitle}>{barTitle}</h1>
          <span />
        </div>
        <div className={styles.body}>
          {waiting ? (
            <>
              {mark(waiting.confirmed ? "clock" : "mail", waiting.confirmed)}
              <h2 id="auth-heading" className={styles.title} tabIndex={-1}>
                {waiting.confirmed ? t("Nalog čeka odobrenje") : t("Provjeri svoj email.")}
              </h2>
              <p className={styles.intro}>
                {!waiting.confirmed
                  ? t(
                      "Otvori link koji smo ti poslali na email. Čim potvrdiš adresu, možeš se prijaviti.",
                    )
                  : waiting.email
                    ? t(
                        "Administrator pregleda svaku registraciju. Javit ćemo ti na {email} čim nalog bude odobren.",
                        { email: waiting.email },
                      )
                    : t(
                        "Administrator pregleda svaku registraciju. Javit ćemo ti emailom čim nalog bude odobren.",
                      )}
              </p>
              {!waiting.confirmed && waiting.email && (
                <p className={styles.intro}>
                  <strong dir="ltr">{waiting.email}</strong>
                </p>
              )}
              <ol className={styles.steps}>
                <li>
                  <span>{t("Registracija je poslana")}</span>
                  {done}
                </li>
                <li>
                  <span>{waiting.confirmed ? t("Email je potvrđen") : t("Potvrda emaila")}</span>
                  {waiting.confirmed ? (
                    done
                  ) : (
                    <span className={styles.pill} data-tone="wait">
                      {t("Čeka te")}
                    </span>
                  )}
                </li>
                {waiting.confirmed && (
                  <li>
                    <span>{t("Odobrenje administratora")}</span>
                    <span className={styles.pill} data-tone="wait">
                      {t("U toku")}
                    </span>
                  </li>
                )}
              </ol>
              <div className={styles.form}>
                {!waiting.confirmed &&
                  verificationSent &&
                  notice(t("Provjeri email za novi link potvrde."), "ok")}
                {error && notice(error, "error")}
                {!waiting.confirmed && verificationEmail && (
                  <button
                    type="button"
                    className="button button-block"
                    disabled={busy}
                    onClick={resendVerification}
                  >
                    {t("Pošalji novu potvrdu emaila")}
                  </button>
                )}
                {closed ? (
                  <p className={styles.help}>
                    {t("Otvaramo uskoro. Javljamo ti emailom kad otvorimo.")}
                  </p>
                ) : (
                  <Link href="/pretraga" className="button button-block">
                    <Icon name="search" />
                    {t("Razgledaj djelatnosti")}
                  </Link>
                )}
              </div>
              <p className={styles.foot}>
                {mode === "sign-in" ? (
                  <button type="button" className={styles.link} onClick={() => setWaiting(null)}>
                    {t("Nazad na prijavu")}
                  </button>
                ) : (
                  <Link href={links.login} className={styles.link}>
                    {t("Nazad na prijavu")}
                  </Link>
                )}
                {" · "}
                <Link href="/pomoc#kontakt" className={styles.link}>
                  {t("Piši podršci")}
                </Link>
              </p>
            </>
          ) : complete ? (
            <div role="status">
              {mark(mode === "reset-password" ? "check" : "mail")}
              <h2 id="auth-heading" className={styles.title}>
                {mode === "reset-password"
                  ? t("Lozinka je promijenjena.")
                  : t("Provjeri svoj email.")}
              </h2>
              <p className={styles.intro}>
                {mode === "reset-request"
                  ? t("Ako nalog postoji, stići će ti link za novu lozinku.")
                  : t("Sada se možeš prijaviti.")}
              </p>
              <div className={styles.form}>
                <Link
                  href={links.login}
                  className={`button button-block ${styles.submit} ${
                    mode === "reset-password" ? "button-primary" : ""
                  }`}
                  data-design="auth-submit"
                >
                  {mode === "reset-password" ? t("Na prijavu") : t("Nazad na prijavu")}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <h2 id="auth-heading" className={styles.title}>
                {t(copy.title)}
              </h2>
              <p className={styles.intro}>{t(intro)}</p>
              <form
                className={styles.form}
                method="post"
                action={endpoints[mode]}
                onSubmit={submit}
              >
                {!available && notice(t("Prijave još nisu otvorene."))}
                {verified && notice(t("Email je potvrđen. Možeš se prijaviti."), "ok")}
                {verificationError &&
                  notice(t("Link za potvrdu nije važeći. Zatraži novu potvrdu pri prijavi."))}
                {mode === "reset-password" && !token && (
                  <p className={styles.notice} data-tone="error" role="alert">
                    <Icon name="warning" />
                    <span>
                      {t("Link nije važeći.")}{" "}
                      <Link href="/zaboravljena-lozinka" className={styles.link}>
                        {t("Zatraži novi link.")}
                      </Link>
                    </span>
                  </p>
                )}
                {verificationSent && notice(t("Provjeri email za novi link potvrde."), "ok")}
                {error && notice(error, "error")}
                {verificationEmail && (
                  <button
                    type="button"
                    className="button button-block"
                    disabled={busy}
                    onClick={resendVerification}
                  >
                    {t("Pošalji novu potvrdu emaila")}
                  </button>
                )}
                {mode === "sign-in" && (
                  <div className={styles.joined}>
                    {field("email", t("Email"), emailInput)}
                    {field("password", t("Lozinka"), passwordInput, showButton)}
                  </div>
                )}
                {mode === "sign-up" && (
                  <>
                    {field(
                      "name",
                      t("Ime i prezime"),
                      <input
                        id={`${fieldId}-name`}
                        name="name"
                        placeholder=" "
                        autoComplete="name"
                        enterKeyHint="next"
                        required
                        minLength={2}
                        maxLength={80}
                        disabled={disabled}
                      />,
                    )}
                    {field("email", t("Email"), emailInput)}
                  </>
                )}
                {mode === "reset-request" && field("email", t("Email"), emailInput)}
                {(mode === "sign-up" || (mode === "reset-password" && token)) && (
                  <div>
                    {field(
                      "password",
                      mode === "reset-password" ? t("Nova lozinka") : t("Lozinka"),
                      passwordInput,
                      showButton,
                    )}
                    <p id="lozinka-uputa" className={styles.help}>
                      {t("Najmanje 12 znakova.")}
                    </p>
                    {suggestion}
                  </div>
                )}
                {mode === "reset-password" &&
                  token &&
                  field(
                    "repeat",
                    t("Ponovi lozinku"),
                    <input
                      id={`${fieldId}-repeat`}
                      name="repeat"
                      ref={repeatField}
                      type={visible ? "text" : "password"}
                      placeholder=" "
                      autoComplete="new-password"
                      enterKeyHint="go"
                      required
                      minLength={12}
                      maxLength={128}
                      disabled={disabled}
                    />,
                  )}
                {mode === "sign-in" && (
                  <div className={styles.between}>
                    <label className={styles.check}>
                      <input name="remember" type="checkbox" defaultChecked disabled={disabled} />
                      <span>{t("Zapamti prijavu")}</span>
                    </label>
                    <Link href="/zaboravljena-lozinka" className={styles.link}>
                      {t("Zaboravljena lozinka")}
                    </Link>
                  </div>
                )}
                {mode === "sign-up" && terms}
                {submitButton}
                {mode === "reset-request" && (
                  <p className={styles.help}>
                    {t(
                      "Ako poruka ne stigne, provjeri neželjenu poštu i da li je adresa tačno unesena.",
                    )}
                  </p>
                )}
              </form>
              {google && (mode === "sign-in" || mode === "sign-up") && (
                <>
                  <p className={styles.or}>{t("ili")}</p>
                  <button
                    type="button"
                    className={`button button-block ${styles.google}`}
                    onClick={startGoogle}
                    disabled={!ready || disabled || (mode === "sign-up" && !termsAccepted)}
                  >
                    <GoogleMark />
                    <span>{t("Nastavi s Googleom")}</span>
                  </button>
                  <p className={styles.help}>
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
                </>
              )}
              {(mode === "sign-in" || mode === "sign-up") && (
                <p className={styles.foot}>
                  {mode === "sign-in" ? (
                    <>
                      {t("Nemaš nalog?")}{" "}
                      <Link href={links.registration} className={styles.link}>
                        {t("Registruj se")}
                      </Link>
                    </>
                  ) : (
                    rich(t("Već imaš nalog? {link}"), {
                      link: (
                        <Link href={links.login} className={styles.link}>
                          {t("Prijavi se")}
                        </Link>
                      ),
                    })
                  )}
                </p>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
