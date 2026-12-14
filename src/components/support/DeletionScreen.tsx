import { headers } from "next/headers";
import Link from "next/link";
import { accountDateInSentence, localDate } from "../../lib/display-date";
import { supportEmail } from "../../lib/support-requests";
import { getAccountService } from "../../server/auth/accounts";
import { getLocale, getTranslator } from "../../server/i18n";
import { closedToVisitor } from "../../server/opening-gate";
import { openDeletionRequest } from "../../server/support-requests";
import { Icon } from "../Icon";
import { Row, rowStyles, ScreenBar } from "../ui/Rows";
import { DeletionRequest, DeletionSent } from "./DeletionRequest";
import styles from "./deletion.module.css";

/**
 * "Brisanje naloga" (/brisanje-naloga) as the fifth version draws it (prototype v5/nalog.html,
 * brisanje): the large title, what can be removed without deleting the account, what to settle
 * first, the warning, and the request at the foot behind one more question in a sheet. It is
 * also the public instruction for deleting an account, so what is deleted and what is kept, and
 * the support address, stay on it.
 */
export async function DeletionScreen() {
  const t = await getTranslator();
  // While the app is closed for the visitor the account's pages are named, not linked.
  const closed = await closedToVisitor();
  const account = await getAccountService()
    ?.read(await headers())
    .catch(() => undefined);
  // A deletion request already waiting: say so, rather than offer to send it again.
  const sent = account ? await openDeletionRequest(account.id).catch(() => null) : null;
  const locale = await getLocale();
  const day = (value: Date) =>
    locale === "bs" ? accountDateInSentence(value) : localDate(value, locale);
  const settings = !closed && Boolean(account);
  const link = (href: string) => (closed ? {} : { href });
  const email = `mailto:${supportEmail}?subject=${encodeURIComponent(
    t("AhiBizz – zahtjev za trajno brisanje naloga"),
  )}`;
  const head = (
    <>
      <ScreenBar
        title={t("Brisanje naloga")}
        backHref={settings ? "/nalog?odjeljak=postavke" : "/privatnost"}
        backLabel={settings ? t("Postavke") : t("Privatnost i podrška")}
      />
      <p className={rowStyles.lead}>{t("Kako zatražiti brisanje AhiBizz naloga i podataka.")}</p>
    </>
  );
  if (sent)
    return (
      <main id="glavni-sadrzaj" className={rowStyles.screen}>
        {head}
        <DeletionSent date={day(sent)} back={settings} />
      </main>
    );
  const sections = (
    <>
      <section className={rowStyles.group} aria-labelledby="brisanje-dio">
        <h2 id="brisanje-dio">{t("Želiš obrisati samo dio?")}</h2>
        <p className={styles.meta}>{t("Za ovo ne treba brisati nalog:")}</p>
        <div className={rowStyles.card}>
          <Row
            title={t("Moje djelatnosti")}
            sub={t("Arhiviraj djelatnost; može se vratiti.")}
            {...link("/nalog?odjeljak=djelatnosti")}
          />
          <Row title={t("Moji reels")} {...link("/nalog/reels")} />
        </div>
      </section>
      <section className={rowStyles.group} aria-labelledby="brisanje-prije">
        <h2 id="brisanje-prije">{t("Prije zahtjeva")}</h2>
        <div className={rowStyles.card}>
          <Row
            icon="calendar"
            title={t("Otvoreni termini i rezervacije")}
            sub={t(
              "Otkaži ih ili ih završi u kalendaru, kao gost ili kao djelatnost. Dok postoje, brisanje se ne može dovršiti.",
            )}
          />
          <Row
            icon="shop"
            title={t("Djelatnosti na tvom nalogu")}
            sub={t(
              "Izbriši ih u Mojim djelatnostima. Za prenos vlasništva pošalji podršci AhiBizz email nove osobe.",
            )}
          />
        </div>
        <div className={styles.note} data-kind="wait">
          <Icon name="warning" />
          <p>
            {t("Brisanjem se brišu profil, djelatnosti, poruke i reels. Ovo se ne može poništiti.")}
          </p>
        </div>
        <p className={styles.meta}>
          {t(
            "Zahtjev obuhvata cijeli nalog. Podrška provjerava da zahtjev šalje vlasnik naloga i obrađuje ga najkasnije u roku od 30 dana.",
          )}
        </p>
      </section>
      <section className={rowStyles.group} aria-labelledby="brisanje-ostaje">
        <h2 id="brisanje-ostaje">{t("Šta se briše, a šta ostaje")}</h2>
        {/* The explaining card, as drawn ("brisanje", "Šta se briše"). */}
        <div className={styles.explain}>
          <p className={styles.text}>
            {t(
              "Brišu se prijava i sesije, profil i njegove fotografije, uređaji za obavijesti, sačuvane pretrage i favoriti, veze i blokade, tvoje recenzije, tvoji Reels i tvoje prijave podršci. Tekst tvojih poruka zamjenjuje se oznakom „[Poruka obrisana]“, a tvoje ime i kontakt uklanjaju se iz rezervacija.",
            )}
          </p>
          <p className={styles.text}>
            {t(
              "Ostaju anonimizirani identifikator naloga, zapisi o prošlim terminima kod djelatnosti bez tvog imena i kontakta, poruke koje su drugi korisnici poslali tebi te evidencija uplata i isticanja koju moramo čuvati zbog zakonskih obaveza.",
            )}
          </p>
        </div>
      </section>
      <section className={rowStyles.group} aria-labelledby="brisanje-email">
        <h2 id="brisanje-email">{account ? t("Kontakt podrške") : t("Pošalji zahtjev emailom")}</h2>
        <p className={styles.meta}>
          {t(
            "Piši s email adrese vezane za nalog. U naslov stavi „Brisanje AhiBizz naloga“. Zahtjev možeš poslati i nakon deinstalacije aplikacije.",
          )}
        </p>
        <div className={rowStyles.card}>
          <Row icon="mail" title={supportEmail} sub={t("Email podrške")} href={email} />
        </div>
      </section>
    </>
  );
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      {head}
      {account ? (
        <DeletionRequest actor={account.id} today={day(new Date())} open={!closed}>
          {sections}
        </DeletionRequest>
      ) : (
        <>
          {sections}
          <div className={styles.foot}>
            <Link
              href={`/prijava?nastavi=${encodeURIComponent("/brisanje-naloga")}`}
              className="button button-ink button-block"
              prefetch={false}
            >
              {t("Prijavi se za slanje zahtjeva")}
            </Link>
          </div>
        </>
      )}
    </main>
  );
}
