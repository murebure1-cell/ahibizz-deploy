import Image from "next/image";
import Link from "next/link";
import { type CSSProperties, Fragment } from "react";
import { closedNotice, landingEntry, landingHero, landingPaths } from "../../lib/landing";
import { getLandingImage, getLandingTranslator } from "../../server/landing-content";
import { Icon } from "../Icon";
import { LogoPattern } from "./LogoPattern";
import shared from "./landing.module.css";
import styles from "./landing-hero.module.css";
import { SignUpDemo } from "./SignUpDemo";

/** A word's place in the heading, which sets when it rises. */
const wordStyle = (index: number) => ({ "--word": index }) as CSSProperties;

/**
 * The heading of the landing page (approved drawing of 2026-12-02): the place, the positioning
 * in one heading and one lead, the two ways in and, while the app is closed, the promise to
 * write by e-mail; beside it the phone with the sign-up loop and two labels from the app.
 *
 * This is the first of the page's four moving places: the heading's words rise one after
 * another, the lead follows, the dot pings, the main button's ring breathes and its sheen
 * passes, the phone rises and floats, the loop plays inside it (only while on the screen) and
 * the pattern drifts behind. The page is complete without any of it.
 *
 * While the app is closed no link here leads into it: the main button is "Registruj se", the
 * second "Prijava". With the app open they are "Uđi u AhiBizz" and "Objavi djelatnost".
 */
export async function LandingHero({ closed }: { closed: boolean }) {
  const [t, image] = await Promise.all([getLandingTranslator(), getLandingImage()]);
  const workerPhoto = image(landingHero.worker.photo);
  const entry = landingEntry(closed);
  const second = closed
    ? { href: landingPaths.signIn, label: t("Prijava") }
    : { href: landingPaths.register, label: t(landingHero.publish) };
  return (
    <section className={styles.hero}>
      <LogoPattern />
      <span className={styles.heroFade} aria-hidden="true" />
      <div className={`${shared.wrap} ${styles.heroRow}`}>
        <div className={styles.heroText}>
          <p className={styles.heroEyebrow}>
            <span className={shared.ping} aria-hidden="true">
              <span />
            </span>
            {t(landingHero.eyebrow)}
          </p>
          {/* The words rise one after another; the text itself stays one plain heading. */}
          <h1 className={styles.heading}>
            {t(landingHero.title)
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
          <p className={styles.heroLead}>{t(landingHero.lead)}</p>
          <div className={`${shared.actions} ${styles.heroActions}`}>
            <Link className={`button button-primary ${shared.cta}`} href={entry.href}>
              <span className={styles.ring} aria-hidden="true" />
              <span className={styles.sheen} aria-hidden="true">
                <span />
              </span>
              {!closed && <Icon name="chevron" />}
              {t(entry.label)}
            </Link>
            <Link className={`button ${shared.cta} ${shared.ghost}`} href={second.href}>
              {second.label}
            </Link>
          </div>
          {closed && (
            <p className={styles.heroNote}>
              <span className={styles.heroNoteMark} aria-hidden="true">
                <Icon name="mail" />
              </span>
              {t(closedNotice)}
            </p>
          )}
        </div>
        {/* A picture of the app, not the app: a made-up person and businesses, nothing to press. */}
        <div className={styles.mock} aria-hidden="true">
          <span className={styles.mockGlow} />
          {/* The labels rest on the phone's frame and the empty foot of its screen, never on
              what it shows or on the text beside it. */}
          <div className={styles.device}>
            <SignUpDemo />
            <div className={`${styles.label} ${styles.labelWorker}`}>
              <Image
                className={styles.labelPhoto}
                src={workerPhoto}
                unoptimized={workerPhoto !== landingHero.worker.photo}
                alt=""
                width={44}
                height={44}
              />
              <span className={styles.labelWords}>
                <b>{landingHero.worker.name}</b>
                <small>
                  {landingHero.worker.place}
                  <span className={styles.labelDot} />
                  <span className={styles.labelOpen}>
                    <span className={styles.labelOpenDot} />
                    {t(landingHero.worker.state)}
                  </span>
                </small>
              </span>
            </div>
            <div className={`${styles.label} ${styles.labelBooking}`}>
              <span className={styles.labelIcon}>
                <Icon name="calendar" />
              </span>
              <span className={styles.labelWords}>
                <b>
                  {t(landingHero.booking.title)}
                  <span className={styles.labelCheck}>
                    <Icon name="check" />
                  </span>
                </b>
                <small>{t(landingHero.booking.when)}</small>
              </span>
            </div>
            <span className={shared.example}>{t("Primjer")}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
