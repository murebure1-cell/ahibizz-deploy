import { headers } from "next/headers";
import Link from "next/link";
import { reelPath } from "../../lib/reel-navigation";
import {
  reportUrl,
  type SupportTarget,
  supportEmail,
  supportScreenTitle,
  supportSubjects,
} from "../../lib/support-requests";
import { getAccountService } from "../../server/auth/accounts";
import { getTranslator } from "../../server/i18n";
import { closedToVisitor } from "../../server/opening-gate";
import styles from "../content-hub/help.module.css";
import { WebIcon } from "../landing/web-icons";
import { DeletionScreen } from "./DeletionScreen";
import { RequestForm } from "./RequestForm";

/**
 * A request to support on its own page (a report, an appeal) as the fifth version draws it
 * (prototype "Web i ulaz"): the way back, the heading and what the request does, the request in
 * its card, then the support address. Account deletion has its own screen (DeletionScreen).
 */
export async function RequestScreen({ target }: { target: SupportTarget }) {
  if (target.subject === "deletion") return <DeletionScreen />;
  const t = await getTranslator();
  const reel = target.subject === "reel";
  // The owner's appeal ("Uloži žalbu") against a warning: not a report of content.
  const warning = target.subject === "warning";
  // While the app is closed for the visitor the account's pages are named, not linked.
  const closed = await closedToVisitor();
  const account = await getAccountService()
    ?.read(await headers())
    .catch(() => undefined);
  const subject = warning ? t("AhiBizz – žalba na opomenu") : t("AhiBizz – prijava sadržaja");
  const email =
    "mailto:" +
    supportEmail +
    "?subject=" +
    encodeURIComponent(subject) +
    "&body=" +
    encodeURIComponent(
      `${t(supportSubjects[target.subject])} · ${target.reference}\n${warning ? t("Razlog žalbe:") : t("Razlog prijave:")} `,
    );
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <article className={styles.reading}>
        <nav className={styles.crumbs} aria-label={t("Nazad")}>
          {reel ? (
            <Link href={reelPath(target.reference)}>
              <WebIcon name="back" size={14} />
              {t("Nazad na Reel")}
            </Link>
          ) : warning && !closed ? (
            <Link href="/nalog?odjeljak=djelatnosti">
              <WebIcon name="back" size={14} />
              {t("Moje djelatnosti")}
            </Link>
          ) : (
            <Link href="/privatnost">
              <WebIcon name="back" size={14} />
              {t("Privatnost i podrška")}
            </Link>
          )}
        </nav>
        <h1 className={styles.title}>{t(supportScreenTitle(target.subject))}</h1>
        {warning ? (
          <p className={styles.lead}>
            {t(
              "Objasni zašto misliš da opomena nije tačna. Ništa drugo ne treba priložiti. Odgovor stiže na email.",
            )}
          </p>
        ) : !reel ? (
          <p className={styles.lead}>
            {t(supportSubjects[target.subject])} · {target.reference}
          </p>
        ) : null}
        {reel && !account && (
          <p>
            <Link
              className="button button-primary"
              href={`/prijava?nastavi=${encodeURIComponent(reportUrl("reel", target.reference))}`}
            >
              {t("Prijavi se za slanje prijave")}
            </Link>
          </p>
        )}
        {account && (
          <RequestForm
            key={account.id + target.subject + target.reference}
            actor={account.id}
            target={target}
          />
        )}
        <section>
          <h2>{account ? t("Kontakt podrške") : t("Pošalji zahtjev emailom")}</h2>
          <p>
            {warning
              ? t("U poruci ostavi oznaku opomene i objasni zašto misliš da nije tačna.")
              : t("U poruci navedi sadržaj koji prijavljuješ i razlog prijave.")}
          </p>
          <a className={styles.email} href={email}>
            <WebIcon name="mail" />
            <span>
              <small>{t("Email podrške")}</small>
              <strong>{supportEmail}</strong>
            </span>
          </a>
        </section>
      </article>
    </main>
  );
}
