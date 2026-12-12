import Link from "next/link";
import type { ReactNode } from "react";
import { getTranslator } from "../../server/i18n";
import { Icon } from "../Icon";
import { rowStyles, ScreenBar } from "../ui/Rows";
import styles from "./app-sign-in.module.css";

export type AppSignInView =
  /** Opened from Postavke, without a sign-in started in the app: what the app's sign-in is. */
  | { kind: "about" }
  | { kind: "invalid" }
  | { kind: "unavailable" }
  /** The administration account works on the website only; `path` leads back here. */
  | { kind: "refused"; path: string }
  | {
      kind: "confirm";
      challenge: string;
      state: string;
      /** This page's own address, for signing in with another account and coming back. */
      path: string;
      account: { id: string; name: string; email: string };
      /** Set when the last confirmation did not reach the app. */
      failure?: string;
    };

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => [...part][0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/**
 * "Prijava u aplikaciju" as the fifth version draws it (prototype v5/nalog.html, aplikacija): the
 * way back to Postavke, the large title and what the app's own sign-in means, one row, one ink
 * action and a quiet line. Confirming hands the app its one-time code through a plain form, so
 * the code never passes through a script.
 */
export async function AppSignIn({ view }: { view: AppSignInView }) {
  const t = await getTranslator();
  const another = (path: string) => `/prijava?dodaj=1&nastavi=${encodeURIComponent(path)}`;
  let body: ReactNode;
  if (view.kind === "about")
    body = (
      <>
        <div className={styles.row}>
          <span className={styles.round} aria-hidden="true">
            <Icon name="mobile" />
          </span>
          <span className={styles.who}>
            <strong>{t("AhiBizz na početnom ekranu")}</strong>
            <span>{t("Otvara se kao aplikacija, bez trake preglednika.")}</span>
          </span>
        </div>
        <Link href="/instaliraj" className="button button-ink button-block" prefetch={false}>
          {t("Instaliraj aplikaciju")}
        </Link>
        <p className={styles.meta}>
          {t("Nalog administracije radi samo na webu. U aplikaciju se prijavi ličnim nalogom.")}
        </p>
      </>
    );
  else if (view.kind === "refused")
    body = (
      <>
        <div className={styles.note} data-kind="error" role="alert">
          <Icon name="shield" />
          <p>
            <strong>{t("Ovaj nalog se ne prijavljuje u aplikaciju")}</strong>
            {t("Nalog administracije radi samo na webu. U aplikaciju se prijavi ličnim nalogom.")}
          </p>
        </div>
        <Link href={another(view.path)} className="button button-block" prefetch={false}>
          {t("Prijavi se drugim nalogom")}
        </Link>
      </>
    );
  else if (view.kind !== "confirm")
    body = (
      <div className={styles.note} data-kind="error" role="alert">
        <Icon name={view.kind === "invalid" ? "warning" : "info"} />
        <p>
          <strong>
            {view.kind === "invalid"
              ? t("Link za prijavu nije ispravan")
              : t("Prijava trenutno nije dostupna")}
          </strong>
          {view.kind === "invalid"
            ? t("Vrati se u aplikaciju i pokreni prijavu ponovo.")
            : t("Pokušaj ponovo za nekoliko minuta.")}
        </p>
      </div>
    );
  else
    body = (
      <>
        <div className={styles.row}>
          <span className={styles.round} data-kind="account" aria-hidden="true">
            {initials(view.account.name)}
          </span>
          <span className={styles.who}>
            <strong>{view.account.name}</strong>
            <span>{view.account.email}</span>
          </span>
        </div>
        {view.failure && (
          <div className={styles.note} data-kind="error" role="alert">
            <Icon name="warning" />
            <p>
              {view.failure === "previse"
                ? t("Previše pokušaja. Pokušaj za nekoliko minuta.")
                : t("Prijava u aplikaciju nije uspjela. Pokušaj ponovo.")}
            </p>
          </div>
        )}
        <form method="post" action="/api/account/app-sign-in" className={styles.form}>
          <input type="hidden" name="izazov" value={view.challenge} />
          <input type="hidden" name="stanje" value={view.state} />
          <input type="hidden" name="nalog" value={view.account.id} />
          <button type="submit" className="button button-ink button-block">
            {t("Nastavi u aplikaciji")}
          </button>
        </form>
        <p className={styles.meta}>
          {t("Nastavi samo ako je prijava upravo pokrenuta u aplikaciji AhiBizz.")}
        </p>
        <Link href={another(view.path)} className={`button-link ${styles.other}`} prefetch={false}>
          {t("Prijavi se drugim nalogom")}
        </Link>
      </>
    );
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t("Prijava u aplikaciju")}
        backHref="/nalog?odjeljak=postavke"
        backLabel={t("Postavke")}
      />
      <p className={rowStyles.lead}>
        {t("Aplikacija dobija svoju prijavu. Odjava na webu je ne odjavljuje.")}
      </p>
      <div className={styles.body}>{body}</div>
    </main>
  );
}
