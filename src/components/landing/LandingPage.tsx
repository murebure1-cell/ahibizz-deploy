import Image from "next/image";
import Link from "next/link";
import {
  businessLimitText,
  chargingNotice,
  closedInvitation,
  closedNotice,
  landingEntry,
  landingFeatures,
  landingPaths,
  landingQuestionsFor,
  landingSections,
  landingSisters,
  landingSteps,
  reelsText,
} from "../../lib/landing";
import { localNumber } from "../../lib/number-format";
import {
  packageBusinessLimit,
  packageFreeMonths,
  packageIds,
  packageMonthlyPrice,
  packageName,
  packageReels,
} from "../../lib/packages";
import { getLocale, getTranslator } from "../../server/i18n";
import { currentOpening } from "../../server/opening-gate";
import { AhiLogo } from "../brand/AhiLogo";
import { Icon } from "../Icon";
import { heroMockCards, heroMockChips } from "./hero-mock-fixture";
import { LandingFooter } from "./LandingFooter";
import { LandingHeader } from "./LandingHeader";
import { LogoPattern, LogoWatermark } from "./LogoPattern";
import shared from "./landing.module.css";
import styles from "./landing-page.module.css";

/** A small dot with a slow ping, beside a label that says something is live. */
function Ping() {
  return (
    <span className={shared.ping} aria-hidden="true">
      <span />
    </span>
  );
}

/**
 * The landing page a visitor without a session sees at "/", as drawn on "Web početna" (and its
 * phone drawing): the heading with a picture of the app, what AhiBizz is, three steps for
 * owners, the part for sisters, the packages, the questions and a closing call. Everything is
 * on the page at rest; motion is decoration only.
 *
 * While the app is closed (lib/opening.ts) no link here leads into it: the main button is
 * "Registruj se", the second "Prijava", and the page says that we open soon and tell a
 * registered person by e-mail. Only a guest ever sees this page, so the state of the opening
 * alone decides.
 */
export async function LandingPage() {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const closed = currentOpening().closed;
  const entry = landingEntry(closed);
  const price = (amount: number) =>
    t("{amount} KM", {
      amount: localNumber(locale, amount, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    });
  return (
    <div className={shared.page}>
      <LandingHeader onLanding closed={closed} />
      <main id="glavni-sadrzaj">
        <section className={`${shared.band} ${styles.hero}`}>
          <LogoPattern />
          <span className={styles.heroFade} aria-hidden="true" />
          <div className={`${shared.wrap} ${styles.heroRow}`}>
            <div className={styles.heroText}>
              <p className={shared.eyebrow}>
                <Ping />
                {t("Bosna i Hercegovina i dijaspora")}
              </p>
              <h1 className={styles.heading}>
                {t("Lokalne djelatnosti i ljudi, na jednom mjestu.")}
              </h1>
              <p className={styles.heroLead}>
                {t(
                  "Pronađi restoran, majstora, smještaj ili vozilo u svom gradu. Ako imaš posao, objavi ga i primaj poruke, termine i rezervacije.",
                )}
              </p>
              <div className={shared.actions}>
                <Link className={`button button-primary ${shared.cta}`} href={entry.href}>
                  <span className={styles.ring} aria-hidden="true" />
                  <Icon name="chevron" />
                  {t(entry.label)}
                </Link>
                <Link
                  className={`button ${shared.cta} ${shared.ghost}`}
                  href={closed ? landingPaths.signIn : landingPaths.register}
                >
                  {closed ? t("Prijava") : t("Objavi djelatnost")}
                </Link>
              </div>
              <p className={styles.heroNote}>
                <Icon name={closed ? "mail" : "phone"} />
                {closed
                  ? t(closedNotice)
                  : t(
                      "Aplikacija za Android i iPhone stiže uskoro. Do tada AhiBizz radi u pregledniku.",
                    )}
              </p>
            </div>
            {/* A picture of the app, not the app: made-up businesses, nothing to press. */}
            <div className={styles.mock} aria-hidden="true">
              <span className={styles.mockGlow} />
              <div className={styles.device}>
                <div className={styles.screen}>
                  <div className={styles.mockBar}>
                    <AhiLogo className={styles.mockLogo} decorative />
                    <span className={styles.mockAvatar} />
                  </div>
                  <span className={styles.mockTitle}>{t("Šta tražiš danas?")}</span>
                  <span className={styles.mockSearch}>
                    <Icon name="search" />
                    {t("Restoran, frizer, apartman…")}
                  </span>
                  <div className={styles.mockChips}>
                    {heroMockChips.map((chip) => (
                      <span key={chip}>{t(chip)}</span>
                    ))}
                  </div>
                  <div className={styles.mockGrid}>
                    {heroMockCards.map((card) => (
                      <div className={styles.mockCard} key={card.name}>
                        <Image src={card.photo} alt="" width={258} height={184} unoptimized />
                        <span>
                          <b>{card.name}</b>
                          <small>{card.line.map((part) => t(part)).join(" · ")}</small>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className={shared.band} id={landingSections.about}>
          <div className={`${shared.wrap} ${shared.stack}`}>
            <div className={shared.intro}>
              <p className={shared.eyebrow}>{t("Šta je AhiBizz")}</p>
              <h2 className={shared.title}>
                {t("Imenik djelatnosti koji je provjerio čovjek, a ne algoritam.")}
              </h2>
              <p className={shared.lead}>
                {t(
                  "Svaki nalog i svaka djelatnost prolaze ručni pregled prije objave. Vidiš ko stoji iza posla, kad radi i kako doći do njega.",
                )}
              </p>
            </div>
            <div className={shared.cards}>
              {landingFeatures.map((card) => (
                <div className={shared.card} key={card.title}>
                  <span className={shared.cardIcon}>
                    <Icon name={card.icon} />
                  </span>
                  <h3>{t(card.title)}</h3>
                  <p>{t(card.text)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={shared.band} id={landingSections.owners}>
          <div className={`${shared.wrap} ${shared.stack}`}>
            <div className={shared.intro}>
              <p className={shared.eyebrow}>{t("Za vlasnike")}</p>
              <h2 className={shared.title}>{t("Tvoja djelatnost na AhiBizzu u tri koraka.")}</h2>
            </div>
            <ol className={styles.steps}>
              {landingSteps.map((step, index) => (
                <li key={step.title}>
                  <span className={styles.stepNumber} aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3>{t(step.title)}</h3>
                  <p>{t(step.text)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={shared.band}>
          <div className={shared.wrap}>
            <div className={styles.sisters}>
              <LogoPattern tile={64} />
              <span className={styles.sistersFade} aria-hidden="true" />
              <div className={shared.intro}>
                <p className={shared.pill}>
                  <Ping />
                  {t("Za sestre")}
                </p>
                <h2 className={shared.title}>{t("Mjesto gdje sestre lako nađu jedna drugu.")}</h2>
                <p className={shared.lead}>
                  {t(
                    "Za sestre koje traže uslugu i za sestre koje vode posao. Posebne pogodnosti uključujemo redom.",
                  )}
                </p>
              </div>
              <div className={shared.cards}>
                {landingSisters.map((card) => (
                  <div className={`${shared.card} ${shared.cardPlain}`} key={card.title}>
                    <span className={shared.cardTop}>
                      <span className={shared.cardIcon}>
                        <Icon name={card.icon} />
                      </span>
                      <span className={shared.soon}>{t("Uskoro")}</span>
                    </span>
                    <h3>{t(card.title)}</h3>
                    <p>{t(card.text)}</p>
                  </div>
                ))}
              </div>
              <div className={styles.sistersAction}>
                <Link
                  className={`button button-primary ${shared.cta}`}
                  href={landingPaths.register}
                >
                  {t("Napravi nalog")}
                </Link>
                <p>{t("Nalog je isti za sve. Pogodnosti za sestre biraš u postavkama.")}</p>
              </div>
            </div>
          </div>
        </section>

        <section className={shared.band} id={landingSections.packages}>
          <div className={`${shared.wrap} ${shared.stack}`}>
            <div className={`${shared.intro} ${shared.introCentre}`}>
              <p className={shared.eyebrow}>{t("Paketi")}</p>
              <h2 className={shared.title}>{t("Jedan paket za sve tvoje djelatnosti.")}</h2>
              <p className={shared.lead}>{t(chargingNotice)}</p>
            </div>
            <div className={styles.packages}>
              {packageIds.map((id) => {
                const name = packageName(id);
                const limit = packageBusinessLimit(id);
                const reels = packageReels(id);
                const free = packageFreeMonths(id);
                const chosen = id === "startup";
                return (
                  <div className={styles.package} data-chosen={chosen || undefined} key={id}>
                    {chosen && <span className={styles.packageBadge}>{t("Najčešći izbor")}</span>}
                    <h3>
                      {id === "business" ? <span className={styles.gold}>{name}</span> : name}
                    </h3>
                    <p className={styles.price}>
                      <b>{price(packageMonthlyPrice(id))}</b>
                      <span>{t("mjesečno")}</span>
                    </p>
                    <p className={styles.free}>
                      {free > 0 && t("Prvih {count} mjeseci besplatno", { count: free })}
                    </p>
                    <ul className={styles.includes}>
                      {[
                        t(businessLimitText(limit), { count: limit }),
                        t(reelsText(reels), { count: reels.count }),
                        t("Poruke, termini i rezervacije"),
                      ].map((line) => (
                        <li key={line}>
                          <Icon name="check" />
                          {line}
                        </li>
                      ))}
                    </ul>
                    {/* Charging is not switched on: every package leads to making an account. */}
                    <Link
                      className={`button ${chosen ? "button-primary" : shared.ghost} ${styles.choose}`}
                      href={landingPaths.register}
                    >
                      {t("Odaberi {name}", { name })}
                    </Link>
                  </div>
                );
              })}
            </div>
            <p className={styles.packagesNote}>
              {t(
                "Cijene su u konvertibilnim markama (KM), mjesečno. Paket ne daje oznaku provjere ni Halal oznaku.",
              )}
            </p>
          </div>
        </section>

        <section className={shared.band} id={landingSections.questions}>
          <div className={`${shared.wrap} ${styles.questions}`}>
            <div className={shared.intro}>
              <p className={shared.eyebrow}>{t("Pitanja")}</p>
              <h2 className={shared.title}>{t("Često pitate")}</h2>
              <p className={shared.lead}>
                {t("Nisi našao odgovor? Piši nam preko kontakt forme.")}
              </p>
              <Link className="text-link" href="/pomoc#kontakt">
                {t("Kontakt")}
                <Icon name="arrow" />
              </Link>
            </div>
            <div>
              {landingQuestionsFor(closed).map((item, index) => (
                <details className={styles.question} key={item.question} open={index === 0}>
                  <summary>
                    {t(item.question)}
                    <Icon name="chevron" />
                  </summary>
                  <p>{t(item.answer)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.closingBand}>
          <div className={shared.wrap}>
            <div className={styles.closing}>
              <LogoWatermark className={styles.closingMark} />
              <div>
                <h2 className={shared.title}>
                  {closed ? t("Uskoro otvaramo") : t("Spreman? Uđi u AhiBizz.")}
                </h2>
                <p className={shared.lead}>
                  {closed
                    ? t(closedInvitation)
                    : t("Pretraga je otvorena svima. Za objavu djelatnosti treba nalog.")}
                </p>
              </div>
              <div className={shared.actions}>
                <Link className={`button button-primary ${shared.cta}`} href={entry.href}>
                  {t(entry.label)}
                </Link>
                <Link
                  className={`button ${shared.cta} ${shared.ghost}`}
                  href={closed ? landingPaths.signIn : landingPaths.register}
                >
                  {closed ? t("Prijava") : t("Napravi nalog")}
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <LandingFooter closed={closed} />
    </div>
  );
}
