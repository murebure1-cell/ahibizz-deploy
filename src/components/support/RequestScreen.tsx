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
import { placeBack } from "../../server/screen-back";
import { openDeletionRequest } from "../../server/support-requests";
import { ScreenBar } from "../ui/Rows";
import { RequestForm } from "./RequestForm";
import styles from "./resources.module.css";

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
  // The bar of look B: the way back to where the screen is opened from, then the large title.
  const place = deletion && !closed ? await placeBack() : null;
  const back = reel
    ? { backHref: reelPath(target.reference), backLabel: t("Reel") }
    : warning && !closed
      ? { backHref: "/nalog?odjeljak=djelatnosti", backLabel: t("Moje djelatnosti") }
      : place
        ? { backHref: place.href, backLabel: t(place.label) }
        : { backHref: "/privatnost", backLabel: t("Privatnost") };
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <ScreenBar title={t(supportScreenTitle(target.subject))} {...back} />
      {deletion ? (
        <>
          <p>
            {t(
              "Zahtjev obuhvata cijeli nalog. Podrška provjerava da zahtjev šalje vlasnik naloga i obrađuje ga najkasnije u roku od 30 dana.",
            )}
          </p>
          <section className={styles.section}>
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
          <section className={styles.section}>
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
          <section className={styles.section}>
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
        <p>
          {t(
            "Objasni zašto misliš da opomena nije tačna. Ništa drugo ne treba priložiti. Odgovor stiže na email.",
          )}
        </p>
      ) : !reel ? (
        <p>
          {t(supportSubjects[target.subject])} · {target.reference}
        </p>
      ) : null}
      {reel && !account && (
        <Link href={`/prijava?nastavi=${encodeURIComponent(reportUrl("reel", target.reference))}`}>
          {t("Prijavi se za slanje prijave")}
        </Link>
      )}
      {sent && (
        <p role="status">
          {t("Zahtjev za brisanje naloga je poslan {date}. Podrška ga obrađuje.", { date: sentOn })}
        </p>
      )}
      {account && !sent && (
        <RequestForm
          key={account.id + target.subject + target.reference}
          actor={account.id}
          target={target}
        />
      )}
      <section className={styles.section}>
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
        <a href={email}>{supportEmail}</a>
      </section>
    </main>
  );
}
