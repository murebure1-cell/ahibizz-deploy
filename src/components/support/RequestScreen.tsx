import { headers } from "next/headers";
import Link from "next/link";
import { accountDateInSentence, localDate } from "../../lib/display-date";
import { reelPath } from "../../lib/reel-navigation";
import {
  reportUrl,
  type SupportTarget,
  supportEmail,
  supportScreenTitle,
  supportSubjects,
} from "../../lib/support-requests";
import { getAccountService } from "../../server/auth/accounts";
import { getLocale, getTranslator } from "../../server/i18n";
import { closedToVisitor } from "../../server/opening-gate";
import { openDeletionRequest } from "../../server/support-requests";
import styles from "../content-hub/help.module.css";
import { WebIcon } from "../landing/web-icons";
import { RequestForm } from "./RequestForm";

/**
 * A request to support on its own page (account deletion, a report, an appeal) as the fifth
 * version draws it (prototype "Web i ulaz", brisanje-naloga): the way back, the heading and what
 * the request does, the request in its card, then the support address.
 */
export async function RequestScreen({ target }: { target: SupportTarget }) {
  const t = await getTranslator();
  const deletion = target.subject === "deletion";
  const reel = target.subject === "reel";
  // The owner's appeal ("Uloži žalbu") against a warning: not a report of content.
  const warning = target.subject === "warning";
  // While the app is closed for the visitor the account's pages are named, not linked.
  const closed = await closedToVisitor();
  const account = await getAccountService()
    ?.read(await headers())
    .catch(() => undefined);
  // A deletion request already waiting: say so, rather than offer to send it again.
  const sent = deletion && account ? await openDeletionRequest(account.id).catch(() => null) : null;
  const locale = await getLocale();
  const sentOn = sent
    ? locale === "bs"
      ? accountDateInSentence(sent)
      : localDate(sent, locale)
    : "";
  const subject = deletion
    ? t("AhiBizz – zahtjev za trajno brisanje naloga")
    : warning
      ? t("AhiBizz – žalba na opomenu")
      : t("AhiBizz – prijava sadržaja");
  const email =
    "mailto:" +
    supportEmail +
    "?subject=" +
    encodeURIComponent(subject) +
    (deletion
      ? ""
      : "&body=" +
        encodeURIComponent(
          `${t(supportSubjects[target.subject])} · ${target.reference}\n${warning ? t("Razlog žalbe:") : t("Razlog prijave:")} `,
        ));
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
        {deletion ? (
          <>
            <p className={styles.lead}>
              {t(
                "Zahtjev obuhvata cijeli nalog. Podrška provjerava da zahtjev šalje vlasnik naloga i obrađuje ga najkasnije u roku od 30 dana.",
              )}
            </p>
            <section>
              <h2>{t("Želiš obrisati samo dio?")}</h2>
              <p>{t("Za ovo ne treba brisati nalog:")}</p>
              <ul>
                <li>
                  {closed ? (
                    <strong>{t("Moje djelatnosti")}</strong>
                  ) : (
                    <Link href="/nalog?odjeljak=djelatnosti">{t("Moje djelatnosti")}</Link>
                  )}
                  :{" "}
                  {t(
                    "izbriši pojedinu djelatnost s njenim fotografijama, opisom, kontaktom, lokacijom i Reelsima.",
                  )}
                </li>
                <li>
                  {closed ? (
                    <strong>{t("Moji reels")}</strong>
                  ) : (
                    <Link href="/nalog/reels">{t("Moji reels")}</Link>
                  )}
                  :{" "}
                  {t(
                    "obriši Reel prije isteka. Svaki Reel se ionako sam briše 24 sata nakon objave.",
                  )}
                </li>
                <li>{t("Recenziju koju si napisao možeš povući na profilu djelatnosti.")}</li>
              </ul>
            </section>
            <section>
              <h2>{t("Prije zahtjeva")}</h2>
              <ul>
                <li>
                  <strong>{t("Otvoreni termini i rezervacije")}</strong>{" "}
                  {t(
                    "(kao gost ili kao djelatnost): otkaži ih ili ih završi u kalendaru. Dok postoje, brisanje se ne može dovršiti.",
                  )}
                </li>
                <li>
                  <strong>{t("Djelatnosti na tvom nalogu")}</strong>:{" "}
                  {t(
                    "izbriši ih u Mojim djelatnostima. Ako djelatnost treba voditi druga osoba, u zahtjevu navedi njen AhiBizz email za prenos vlasništva. Podrška provjerava prenos prije nego što ga izvrši.",
                  )}
                </li>
              </ul>
            </section>
            <section>
              <h2>{t("Šta se briše, a šta ostaje")}</h2>
              <p>
                {t(
                  "Brišu se prijava i sesije, profil i njegove fotografije, uređaji za obavijesti, sačuvane pretrage i favoriti, veze i blokade, tvoje recenzije, tvoji Reels i tvoje prijave podršci. Tekst tvojih poruka zamjenjuje se oznakom „[Poruka obrisana]“, a tvoje ime i kontakt uklanjaju se iz rezervacija.",
                )}
              </p>
              <p>
                {t(
                  "Ostaju anonimizirani identifikator naloga, zapisi o prošlim terminima kod djelatnosti bez tvog imena i kontakta, poruke koje su drugi korisnici poslali tebi te evidencija uplata i isticanja koju moramo čuvati zbog zakonskih obaveza.",
                )}
              </p>
            </section>
          </>
        ) : warning ? (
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
        {sent && (
          <div className={styles.sent} role="status">
            <span className={styles.sentMark}>
              <WebIcon name="check" />
            </span>
            <h3>
              {t("Zahtjev za brisanje naloga je poslan {date}. Podrška ga obrađuje.", {
                date: sentOn,
              })}
            </h3>
          </div>
        )}
        {account && !sent && (
          <RequestForm
            key={account.id + target.subject + target.reference}
            actor={account.id}
            target={target}
          />
        )}
        <section>
          <h2>{account ? t("Kontakt podrške") : t("Pošalji zahtjev emailom")}</h2>
          <p>
            {deletion
              ? t(
                  "Piši s email adrese vezane za nalog. U naslov stavi „Brisanje AhiBizz naloga“. Zahtjev možeš poslati i nakon deinstalacije aplikacije.",
                )
              : warning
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
