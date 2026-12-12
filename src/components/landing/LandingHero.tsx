import Image from "next/image";
import Link from "next/link";
import { closedNotice, landingEntry, landingHero, landingPaths } from "../../lib/landing";
import { getLandingImage, getLandingTranslator } from "../../server/landing-content";
import { HeroGallery } from "./HeroGallery";
import shared from "./landing.module.css";
import styles from "./landing-hero.module.css";
import { WebIcon } from "./web-icons";

/**
 * The five photos beside the heading (prototype "Web i ulaz", galerija): crops of the photos on
 * the owner's canvas. The owner can put his own in their place in the landing editor.
 */
export const heroPhotos = [
  "/foto/restoran.webp",
  "/foto/v4-enterijer-sto.webp",
  "/foto/v4-selidba-kutije.webp",
  "/foto/v4-boravak-sofa.webp",
  "/foto/v4-restoran-sank.webp",
] as const;

/**
 * The heading of the landing page as drawn in the fifth version (Airbnb's web, our colours): the
 * place with its pinging dot, one heading, one lead, the two ways in and, while the app is
 * closed, the promise to write by e-mail; beside it the photo grid, on a phone a row of photos to
 * swipe above the text. The ping is the one thing that moves, and it waits off the screen.
 *
 * While the app is closed no link here leads into it: the main button is "Registruj se", the
 * second "Prijava". With the app open they are "Uđi u AhiBizz" and "Objavi djelatnost".
 */
export async function LandingHero({ closed }: { closed: boolean }) {
  const [t, image] = await Promise.all([getLandingTranslator(), getLandingImage()]);
  const photos = heroPhotos.map((src) => image(src));
  const entry = landingEntry(closed);
  const second = closed
    ? { href: landingPaths.signIn, label: t("Prijava") }
    : { href: landingPaths.register, label: t(landingHero.publish) };
  return (
    <div className={shared.wrap}>
      <div className={styles.hero}>
        <div className={styles.text}>
          <p className={styles.eyebrow}>
            <span className={styles.ping} aria-hidden="true" data-loop="" />
            {t(landingHero.eyebrow)}
          </p>
          <h1 className={styles.title}>{t(landingHero.title)}</h1>
          <p className={styles.lead}>{t(landingHero.lead)}</p>
          <div className={shared.actions}>
            <Link
              className={`button button-primary ${shared.big} ${shared.press}`}
              href={entry.href}
            >
              {t(entry.label)}
            </Link>
            <Link className={`button ${shared.big} ${shared.press}`} href={second.href}>
              {second.label}
            </Link>
          </div>
          {closed && (
            <p className={styles.notice}>
              <WebIcon name="info" />
              <span>{t(closedNotice)}</span>
            </p>
          )}
        </div>
        <div className={styles.gallery} aria-hidden="true">
          {photos.map((src, index) => (
            <Image
              key={src}
              src={src}
              alt=""
              width={720}
              height={540}
              unoptimized
              loading={index === 0 ? "eager" : "lazy"}
            />
          ))}
        </div>
        <HeroGallery photos={photos} />
      </div>
    </div>
  );
}
