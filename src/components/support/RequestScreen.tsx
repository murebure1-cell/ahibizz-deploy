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
import { Row, RowGroup, rowStyles, ScreenBar } from "../ui/Rows";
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
  // The way back, as the crumbs led before, now the bar's back button.
  const back = reel
    ? { href: reelPath(target.reference), label: t("Nazad na Reel") }
    : warning && !closed
      ? { href: "/nalog?odjeljak=djelatnosti", label: t("Moje djelatnosti") }
      : { href: "/privatnost", label: t("Privatnost i podrška") };
  // iPhone look (owner, 2026-12-14; canvas PostavkeApp, "Prijavi sadržaj"): the bar and the large
  // title, what is reported, the reason in a grouped card, then the support address in its row.
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={t(supportScreenTitle(target.subject))}
        backHref={back.href}
        backLabel={back.label}
      />
      {warning ? (
        <p className={rowStyles.lead}>
          {t(
            "Objasni zašto misliš da opomena nije tačna. Ništa drugo ne treba priložiti. Odgovor stiže na email.",
          )}
        </p>
      ) : !reel ? (
        <p className={rowStyles.lead}>
          {t(supportSubjects[target.subject])} · {target.reference}
        </p>
      ) : null}
      {reel && !account && (
        <div className={rowStyles.actions}>
          <Link
            className="button button-primary"
            href={`/prijava?nastavi=${encodeURIComponent(reportUrl("reel", target.reference))}`}
          >
            {t("Prijavi se za slanje prijave")}
          </Link>
        </div>
      )}
      {account && (
        <RequestForm
          key={account.id + target.subject + target.reference}
          actor={account.id}
          target={target}
        />
      )}
      <RowGroup title={account ? t("Kontakt podrške") : t("Pošalji zahtjev emailom")}>
        <Row icon="mail" title={supportEmail} sub={t("Email podrške")} href={email} />
      </RowGroup>
      <p className={rowStyles.footnote}>
        {warning
          ? t("U poruci ostavi oznaku opomene i objasni zašto misliš da nije tačna.")
          : t("U poruci navedi sadržaj koji prijavljuješ i razlog prijave.")}
      </p>
    </main>
  );
}
