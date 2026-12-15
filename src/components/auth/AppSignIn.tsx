import Link from "next/link";
import { homePath } from "../../lib/front-page";
import { getTranslator } from "../../server/i18n";
import { Icon } from "../Icon";
import { RowGroup, rowStyles, ScreenBar } from "../ui/Rows";
import styles from "./app-sign-in.module.css";

export type AppSignInView =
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
 * "Prijava u aplikaciju": the account the app will be signed in to, and one action that hands
 * the app its one-time code. A plain form, so the code never passes through a script. The
 * native app opens it in the browser, so its way back is the home page.
 */
export async function AppSignIn({ view }: { view: AppSignInView }) {
  const t = await getTranslator();
  const bar = (
    <ScreenBar title={t("Prijava u aplikaciju")} backHref={homePath} backLabel={t("Početna")} />
  );
  const otherAccount = (path: string) => (
    <Link
      href={`/prijava?dodaj=1&nastavi=${encodeURIComponent(path)}`}
      className="button"
      prefetch={false}
    >
      {t("Prijavi se drugim nalogom")}
    </Link>
  );
  if (view.kind === "refused")
    return (
      <main id="glavni-sadrzaj" className={rowStyles.screen}>
        {bar}
        <div className={`${rowStyles.infoCard} ${styles.state}`}>
          <span className={styles.sign} data-kind="error">
            <Icon name="shield" />
          </span>
          <h2>{t("Ovaj nalog se ne prijavljuje u aplikaciju")}</h2>
          <p>
            {t("Nalog administracije radi samo na webu. U aplikaciju se prijavi ličnim nalogom.")}
          </p>
        </div>
        <div className={rowStyles.actions}>{otherAccount(view.path)}</div>
      </main>
    );
  if (view.kind !== "confirm")
    return (
      <main id="glavni-sadrzaj" className={rowStyles.screen}>
        {bar}
        <div className={`${rowStyles.infoCard} ${styles.state}`}>
          <span className={styles.sign} data-kind="error">
            <Icon name={view.kind === "invalid" ? "close" : "info"} />
          </span>
          <h2>
            {view.kind === "invalid"
              ? t("Link za prijavu nije ispravan")
              : t("Prijava trenutno nije dostupna")}
          </h2>
          <p>
            {view.kind === "invalid"
              ? t("Vrati se u aplikaciju i pokreni prijavu ponovo.")
              : t("Pokušaj ponovo za nekoliko minuta.")}
          </p>
        </div>
      </main>
    );
  const { account } = view;
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      {bar}
      <p className={rowStyles.lead}>
        {t("Nastavi samo ako je prijava upravo pokrenuta u aplikaciji AhiBizz.")}
      </p>
      <RowGroup>
        <div className={rowStyles.row} data-two="">
          <span className={styles.avatar} aria-hidden="true">
            {initials(account.name)}
          </span>
          <span className={rowStyles.text}>
            <span className={rowStyles.title} dir="auto">
              {account.name}
            </span>
            <span className={rowStyles.sub}>{account.email}</span>
          </span>
        </div>
      </RowGroup>
      {view.failure && (
        <p role="alert" className={styles.error}>
          {view.failure === "previse"
            ? t("Previše pokušaja. Pokušaj za nekoliko minuta.")
            : t("Prijava u aplikaciju nije uspjela. Pokušaj ponovo.")}
        </p>
      )}
      <form method="post" action="/api/account/app-sign-in" className={rowStyles.actions}>
        <input type="hidden" name="izazov" value={view.challenge} />
        <input type="hidden" name="stanje" value={view.state} />
        <input type="hidden" name="nalog" value={account.id} />
        <button type="submit" className="button button-primary">
          {t("Nastavi u aplikaciji")}
        </button>
        {otherAccount(view.path)}
      </form>
      <p className={rowStyles.footnote}>
        {t("Aplikacija dobija svoju prijavu. Odjava na webu je ne odjavljuje.")}
      </p>
    </main>
  );
}
