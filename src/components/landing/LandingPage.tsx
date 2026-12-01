import Link from "next/link";
import { type CSSProperties, Fragment } from "react";
import {
  businessLimitText,
  chargingNotice,
  closedInvitation,
  closedNotice,
  freeThenPriceText,
  landingEnterprise,
  landingEntry,
  landingFeatures,
  landingPaths,
  landingQuestionsFor,
  landingSections,
  landingSisters,
  landingSteps,
  membershipInApp,
  reelsText,
  unitLimitText,
} from "../../lib/landing";
import { sampleMember } from "../../lib/member-card";
import { localNumber } from "../../lib/number-format";
import {
  enterpriseOffer,
  packageBusinessLimit,
  packageFreeMonths,
  packageIds,
  packageMonthlyPrice,
  packageName,
  packageReels,
  packageUnitLimit,
} from "../../lib/packages";
import { getLocale, getTranslator } from "../../server/i18n";
import { currentOpening } from "../../server/opening-gate";
import { AhiLogo } from "../brand/AhiLogo";
import { Icon } from "../Icon";
import { MemberCard } from "../membership/MemberCard";
import { AhiBotSection } from "./AhiBotSection";
import { BrandSetSection } from "./BrandSetSection";
import { heroMockCards } from "./hero-mock-fixture";
import { InstallCard } from "./InstallCard";
import { LandingFooter } from "./LandingFooter";
import { LandingHeader } from "./LandingHeader";
import { LandingReveal } from "./LandingReveal";
import { LogoPattern, LogoWatermark } from "./LogoPattern";
import shared from "./landing.module.css";
import styles from "./landing-page.module.css";
import { PackagePrice } from "./PackagePrice";
import { SignUpDemo } from "./SignUpDemo";

/** A small dot with a slow ping, beside a label that says something is live. */
function Ping() {
  return (
    <span className={shared.ping} aria-hidden="true">
      <span />
    </span>
  );
}

/** A word's place in the heading, which sets when it fades in. */
const wordStyle = (index: number) => ({ "--word": index }) as CSSProperties;

/** The sparkline of the month's bookings in the money motif, drawn on a 200 by 46 grid. */
const sparkline = "M2 40 L30 34 L58 37 L86 26 L114 29 L142 17 L170 20 L196 6";

/**
 * The landing page a visitor without a session sees at "/", as drawn on "Web početna" (and its
 * phone drawing): the heading with a picture of the app joining AhiBizz and a card to install it,
 * what AhiBizz is, three steps for owners, the part for sisters, Ahi bot, the memberships
 * ("članarine"), the AhiBizz set (Ahi bot and the set both "Uskoro"), the questions and a
 * closing call. Everything is on the page at rest; motion is decoration only.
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
              <p className={`${shared.eyebrow} ${styles.heroEyebrow}`}>
                <Ping />
                {t("Bosna i Hercegovina i dijaspora")}
              </p>
              {/* The words fade in one after another; the text itself stays one plain heading. */}
              <h1 className={styles.heading}>
                {t("Lokalne djelatnosti i ljudi, na jednom mjestu.")
                  .split(" ")
                  .map((word, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: A word may repeat; its place is its identity.
                    <Fragment key={index}>
                      {index > 0 && " "}
                      <span className={styles.word} style={wordStyle(index)}>
                        {word}
                      </span>
                    </Fragment>
                  ))}
              </h1>
              <p className={styles.heroLead}>
                {t(
                  "Pronađi restoran, majstora, smještaj ili vozilo u svom gradu. Ako imaš posao, objavi ga i primaj poruke, termine i rezervacije.",
                )}
              </p>
              <div className={`${shared.actions} ${styles.heroActions}`}>
                <Link className={`button button-primary ${shared.cta}`} href={entry.href}>
                  <span className={styles.ring} aria-hidden="true" />
                  <span className={styles.sheen} aria-hidden="true">
                    <span />
                  </span>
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
              {closed && (
                <p className={styles.heroNote}>
                  <Icon name="mail" />
                  {t(closedNotice)}
                </p>
              )}
              <InstallCard placement="hero" className={styles.heroInstall} />
            </div>
            {/* A picture of the app, not the app: a made-up person and businesses, nothing to press. */}
            <div className={styles.mock} aria-hidden="true">
              <span className={styles.mockGlow} />
              <div className={styles.device}>
                <SignUpDemo />
              </div>
              {/*
               * The money motif (WebPocetna wp-book, wp-chip, wp-line): a booking is confirmed,
               * its takings float up, the month's line draws itself. A picture, like the app's.
               */}
              <div className={styles.booking}>
                <div className={styles.bookingHead}>
                  <span className={styles.bookingIcon}>
                    <Icon name="calendar" />
                  </span>
                  <span>
                    <small>{t("Nova rezervacija")}</small>
                    <b>{heroMockCards[1].name}</b>
                  </span>
                </div>
                <span className={styles.bookingLine}>
                  {heroMockCards[1].line.map((part) => t(part)).join(" · ")}
                </span>
                <span className={styles.confirmed}>
                  <Icon name="check" />
                  {t("Potvrđeno")}
                </span>
              </div>
              <span className={styles.takings}>+{price(25)}</span>
              <div className={styles.revenue}>
                <div className={styles.revenueHead}>
                  <small>{t("Rezervacije · novembar")}</small>
                  <span className={styles.coins}>
                    <span className={styles.coin}>KM</span>
                    <span className={styles.coin}>KM</span>
                    <span className={styles.coin}>KM</span>
                  </span>
                </div>
                <svg className={styles.spark} viewBox="0 0 200 46" aria-hidden="true">
                  <path className={styles.sparkTrack} d={sparkline} />
                  <path className={styles.sparkLine} d={sparkline} />
                  <circle className={styles.sparkDot} cx="196" cy="6" r="4.5" />
                </svg>
              </div>
            </div>
            <InstallCard placement="below" />
          </div>
        </section>

        <section className={shared.band} id={landingSections.about}>
          <div className={`${shared.wrap} ${shared.stack}`}>
            <div className={shared.intro} data-reveal>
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
            <div className={shared.cards} data-reveal="stagger">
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
            <div className={shared.intro} data-reveal>
              <p className={shared.eyebrow}>{t("Za vlasnike")}</p>
              <h2 className={shared.title}>{t("Tvoja djelatnost na AhiBizzu u tri koraka.")}</h2>
            </div>
            <ol className={styles.steps} data-reveal="stagger">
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
              <div className={shared.intro} data-reveal>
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
              <div className={shared.cards} data-reveal="stagger">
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
              <div className={styles.sistersAction} data-reveal>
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

        <AhiBotSection />

        <section className={`${shared.band} ${shared.bandPatterned}`} id={landingSections.packages}>
          <span className={shared.bandPattern} aria-hidden="true">
            <LogoPattern soft />
          </span>
          <div className={`${shared.wrap} ${shared.stack}`}>
            <div className={`${shared.intro} ${shared.introCentre}`} data-reveal>
              <p className={shared.eyebrow}>{t("Članarine")}</p>
              <h2 className={shared.title}>{t("Jedna članarina za sve tvoje djelatnosti.")}</h2>
              <p className={shared.lead}>
                {t(chargingNotice)} {t(membershipInApp)}
              </p>
            </div>
            <div className={styles.packages} data-reveal="stagger">
              {packageIds.map((id) => {
                const name = packageName(id);
                const limit = packageBusinessLimit(id);
                const reels = packageReels(id);
                const free = packageFreeMonths(id);
                const units = packageUnitLimit(id);
                const chosen = id === "startup";
                return (
                  <div
                    className={styles.package}
                    data-chosen={chosen || undefined}
                    data-card-host=""
                    key={id}
                  >
                    {/* The membership card of this package floats above it (board "Članske kartice"). */}
                    <div className={styles.packageCard}>
                      <MemberCard
                        tier={id}
                        name={sampleMember.name}
                        memberNumber={sampleMember.memberNumber}
                        sinceYear={sampleMember.sinceYear}
                        size="fill"
                        decorative
                        showcase
                        t={t}
                      />
                    </div>
                    {chosen && <span className={styles.packageBadge}>{t("Najčešći izbor")}</span>}
                    <h3>
                      {id === "business" ? <span className={styles.gold}>{name}</span> : name}
                    </h3>
                    <p className={styles.price}>
                      <PackagePrice
                        className={styles.priceAmount}
                        amount={packageMonthlyPrice(id)}
                      />
                      <span className={styles.pricePer}>{t("mjesečno")}</span>
                    </p>
                    <p className={styles.free}>
                      {free > 0 &&
                        t(freeThenPriceText, {
                          count: free,
                          price: price(packageMonthlyPrice(id)),
                        })}
                    </p>
                    <ul className={styles.includes}>
                      {[
                        t(businessLimitText(limit), { count: limit }),
                        t(reelsText(reels), { count: reels.count }),
                        t(unitLimitText(units), { count: units }),
                        t("Poruke, termini i rezervacije"),
                      ].map((line, index) => (
                        <li key={line} style={{ "--n": index } as CSSProperties}>
                          <Icon name="check" />
                          {line}
                        </li>
                      ))}
                    </ul>
                    {/* Charging is not switched on: every membership leads to making an account. */}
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
            {/*
             * Enterprise (2026-11-30): terms by agreement. Not a package an account can hold and
             * no checkout; "Javi nam se" opens the contact form on the help page.
             */}
            <div className={styles.enterpriseCard} data-card-host="" data-reveal>
              <div className={styles.packageCard}>
                <MemberCard
                  tier="enterprise"
                  name={sampleMember.name}
                  memberNumber={sampleMember.memberNumber}
                  sinceYear={sampleMember.sinceYear}
                  size="fill"
                  decorative
                  motion
                  showcase
                  t={t}
                />
              </div>
            </div>
            <div className={styles.enterprise} data-reveal>
              <span className={styles.enterpriseRing} aria-hidden="true" />
              <div className={styles.enterpriseInner}>
                <span className={styles.enterpriseGlow} aria-hidden="true" />
                <span className={styles.enterpriseGlint} aria-hidden="true">
                  <span />
                </span>
                <div className={styles.enterpriseHead}>
                  <span className={styles.enterprisePill}>{t(landingEnterprise.pill)}</span>
                  <h3 className={styles.enterpriseName}>{enterpriseOffer.name}</h3>
                  <p className={styles.enterprisePrice} data-wipe="">
                    {t(landingEnterprise.price)}
                  </p>
                  <p className={styles.enterpriseText}>{t(landingEnterprise.text)}</p>
                </div>
                <div className={styles.enterpriseList}>
                  <p>{t(landingEnterprise.includesLead)}</p>
                  <ul>
                    {landingEnterprise.includes.map((line) => (
                      <li key={line}>
                        <Icon name="check" />
                        {t(line)}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className={styles.enterpriseFrame}>
                  <span className={styles.frameAvatar} aria-hidden="true">
                    <span className={styles.frameSpin} />
                    <span className={styles.frameFace}>
                      {landingEnterprise.frameSample.initials}
                    </span>
                  </span>
                  <span className={styles.frameText}>
                    <b aria-hidden="true">{landingEnterprise.frameSample.name}</b>
                    <small>{t(landingEnterprise.frameNote)}</small>
                  </span>
                </div>
                <Link
                  className={`button ${styles.enterpriseAction}`}
                  href={enterpriseOffer.contactHref}
                >
                  {t(landingEnterprise.action)}
                  <Icon name="arrow" />
                </Link>
              </div>
            </div>
            <p className={styles.packagesNote} data-reveal>
              {t(
                "Cijene su u konvertibilnim markama (KM), mjesečno. Članarina ne donosi značku verifikacije ni Halal oznaku.",
              )}
            </p>
          </div>
        </section>

        <BrandSetSection />

        <section className={shared.band} id={landingSections.questions}>
          <div className={`${shared.wrap} ${styles.questions}`}>
            <div className={shared.intro} data-reveal>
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
            <div data-reveal>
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
            <div className={styles.closing} data-reveal>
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
      <LandingReveal />
    </div>
  );
}
