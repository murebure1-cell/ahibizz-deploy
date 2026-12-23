"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { previousIs } from "../../lib/back-navigation";
import { messageLink } from "../../lib/messaging";
import {
  businessContactLinks,
  businessDirections,
  businessLocationLabel,
  displayPhone,
  type PublicBusinessView,
  publicBusinessPoint,
  safeBusinessImage,
} from "../../lib/public-business";
import { reportUrl } from "../../lib/support-requests";
import { isPlainClick, returnToCard } from "../../lib/view-transition";
import { AhiMark } from "../AhiMark";
import { FavoriteButton } from "../favorites/FavoriteButton";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { BusinessReviews } from "../reviews/BusinessReviews";
import { VerificationBadge } from "../VerificationBadge";
import { PartWatch, sendTouch } from "../ViewBeacon";
import { BusinessAmenities, BusinessHours, BusinessHoursSheet } from "./BusinessDetails";
import { BusinessGallery } from "./BusinessGallery";
import { BusinessLogo } from "./BusinessLogo";
import { BusinessRating } from "./BusinessRating";
import { PublicProfileMap } from "./PublicProfileMap";
import styles from "./public-profile.module.css";
import { ShareButton } from "./ShareButton";
import { SisterLedPill } from "./SisterLedPill";
import sisterStyles from "./sister-led.module.css";

export function PublicBusinessProfile({
  business,
  backHref = "/pretraga",
  preview = false,
  children,
  actions,
  messageHref,
  offerLinks: _offerLinks,
  offerSections,
  sponsor,
  storyHref,
  ruleReportHref,
  ownerPerson,
}: {
  /** The owner's name; a link to the personal profile where that profile is public. */
  ownerPerson?: { id: string; name: string; open: boolean } | null;
  /** "Prijavi kršenje pravila" for everyone but the business's owner. */
  ruleReportHref?: string;
  /** Set when the business has live Reels: a ring on the logo opens them as a story. */
  storyHref?: string;
  business: PublicBusinessView;
  backHref?: string | null;
  preview?: boolean;
  children?: ReactNode;
  actions?: ReactNode;
  messageHref?: string;
  offerLinks?: ReactNode;
  offerSections?: ReactNode;
  sponsor?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const links = businessContactLinks(business);
  const point = publicBusinessPoint(business);
  const driving = businessDirections(business, "driving");
  const walking = businessDirections(business, "walking");
  const hasAddress = Boolean(
    business.addressLine?.trim() ||
      business.city?.trim() ||
      /^[a-z]{2}$/i.test(business.countryCode ?? ""),
  );
  const location = hasAddress
    ? businessLocationLabel(business, locale, t)
    : point
      ? t("Lokacija je označena na mapi.")
      : businessLocationLabel(business, locale, t);
  // The kind where the owner chose one ("Pekara", owner 2026-12-06), as on the cards, else the
  // main category; then the street and the city. The full address stays in the location section.
  const kindName = business.subcategoryName || business.categoryName;
  const taxonomy = kindName ? t(kindName) : "";
  const shortLocation =
    [business.addressLine?.trim(), business.city?.trim()].filter(Boolean).join(", ") || location;
  const photo = safeBusinessImage(business.image, preview);
  const logo = safeBusinessImage(business.logo, preview);
  const cover = photo && photo.src !== logo?.src ? photo : undefined;
  const gallery = (business.gallery ?? []).slice(0, 8).flatMap((image) => {
    const safe = safeBusinessImage(image, preview);
    return safe ? [safe] : [];
  });
  const hasAppointments = Boolean(children);
  const hasAbout = Boolean(business.description?.trim() || business.details?.amenities.length);
  const hasLocation = hasAddress || Boolean(point);
  // "Samo za žene" is the owner's own statement: quiet text in the summary, never a badge.
  const womenOnly = business.womenOnlyService === true;
  const summaryLine = (taxonomy || hasLocation || womenOnly) && (
    <p className={styles.summary}>
      {taxonomy}
      {taxonomy && hasLocation && " · "}
      {hasLocation && <bdi>{shortLocation}</bdi>}
      {womenOnly && (taxonomy || hasLocation) && " · "}
      {womenOnly && t("Samo za žene")}
    </p>
  );
  // Every subcategory the owner chose (0089), the main one first, each opening search.
  const kindsLine = Boolean(business.otherKinds?.length) && (
    <p className={styles.kinds}>
      {[
        ...(business.subcategoryId && business.subcategoryName
          ? [{ id: business.subcategoryId, name: business.subcategoryName }]
          : []),
        ...(business.otherKinds ?? []),
      ].map((kind, index) => (
        <a
          key={kind.id}
          href={`/pretraga?${new URLSearchParams({ subcategoryId: kind.id })}`}
          data-main={index === 0 ? "" : undefined}
        >
          {t(kind.name)}
        </a>
      ))}
    </p>
  );
  const contactMessage =
    messageHref ?? (!preview ? messageLink({ kind: "business", targetId: business.id }) : null);
  const hasContact = Boolean(links.phone || links.email || links.website || contactMessage);
  const Title = backHref === null ? "h2" : "h1";

  return (
    <article
      aria-label={t("Poslovni profil")}
      className={styles.profile}
      data-design="business-profile"
      data-preview={preview || undefined}
      data-embedded={backHref === null || undefined}
    >
      <div
        className={styles.cover}
        data-design="business-cover"
        data-photo={Boolean(cover)}
        data-vt-cover={business.id}
        data-vt-path={pathname}
      >
        {cover ? (
          <Image
            src={cover.src}
            data-design="business-photo"
            alt={t(cover.alt)}
            fill
            sizes="(max-width: 700px) 100vw, 1160px"
            loading="eager"
            fetchPriority="high"
            unoptimized
          />
        ) : (
          <AhiMark size={57} className={styles.brandMark} />
        )}
        <div className={styles.coverBar} data-vt-part="cover-bar">
          {backHref !== null && (
            <Link
              className={styles.coverControl}
              href={backHref}
              data-vt-own=""
              onClick={(event) => {
                // Back to the list: the cover shrinks into its card there (AnimKartica).
                if (!isPlainClick(event, event.currentTarget.getAttribute("target"))) return;
                // Where the list is the page shown just before, step back instead of pushing it.
                const back = previousIs(backHref) && window.history.length > 1;
                const go = () => (back ? window.history.back() : router.push(backHref));
                const cover = event.currentTarget.closest<HTMLElement>("[data-vt-cover]");
                const started =
                  cover !== null && returnToCard({ businessId: business.id, cover, update: go });
                if (started) event.preventDefault();
                else if (back) {
                  event.preventDefault();
                  go();
                }
              }}
              aria-label={
                backHref.startsWith("/pretraga?")
                  ? t("Nazad na rezultate")
                  : backHref === "/pretraga"
                    ? t("Sve djelatnosti")
                    : t("Nazad")
              }
            >
              <Icon name="chevron" />
            </Link>
          )}
          {!preview && (
            // As drawn: save, report (a shield) and share, each a round frosted button.
            <div className={styles.coverActions}>
              <FavoriteButton businessId={business.id} title={business.title} compact />
              {/* One report entry: a visitor reports a rule breach into the inspection queue;
                  only the owner, who gets no rule report, keeps the support form. */}
              {ruleReportHref ? (
                <Link
                  className={styles.coverControl}
                  href={ruleReportHref}
                  prefetch={false}
                  aria-label={t("Prijavi kršenje pravila")}
                  title={t("Prijavi kršenje pravila")}
                >
                  <Icon name="shield" />
                </Link>
              ) : (
                <Link
                  className={styles.coverControl}
                  href={reportUrl("business", business.id)}
                  aria-label={t("Prijavi djelatnost")}
                  title={t("Prijavi djelatnost")}
                >
                  <Icon name="shield" />
                </Link>
              )}
              <ShareButton
                title={business.title}
                path={`/djelatnosti/${business.id}`}
                className={styles.coverControl}
                statusClassName={styles.shareStatus}
              />
            </div>
          )}
        </div>
      </div>

      <header className={styles.identity} data-vt-part="identity">
        <div className={styles.identityTop} data-vt-part="title">
          {storyHref ? (
            <Link
              href={storyHref}
              className={styles.storyRing}
              aria-label={t("Pogledaj Reels")}
              prefetch={false}
            >
              <span className={styles.logo}>
                <BusinessLogo src={logo?.src} alt="" sizes="54px" priority />
              </span>
            </Link>
          ) : (
            // Drawn without a logo: the placeholder mark is left out, an owner's logo stays.
            logo && (
              <div className={styles.logo}>
                <BusinessLogo src={logo.src} alt={t(logo.alt)} sizes="54px" priority />
              </div>
            )
          )}
          <div className={styles.title}>
            <Title>
              <bdi>{business.title}</bdi>
              {business.verified && <VerificationBadge kind="business" />}
            </Title>
            {business.sisterLed ? (
              <div className={sisterStyles.line}>
                <SisterLedPill />
                {summaryLine}
                {kindsLine}
              </div>
            ) : (
              <>
                {summaryLine}
                {kindsLine}
              </>
            )}
          </div>
        </div>
        {ownerPerson &&
          (ownerPerson.open ? (
            <Link className={styles.ownerLink} href={`/ljudi/${ownerPerson.id}`} prefetch={false}>
              <Icon name="user" />
              <span>
                {t("Vlasnik")}: <bdi>{ownerPerson.name}</bdi>
              </span>
            </Link>
          ) : (
            <p className={styles.ownerLink} data-plain="">
              <Icon name="user" />
              <span>
                {t("Vlasnik")}: <bdi>{ownerPerson.name}</bdi>
              </span>
            </p>
          ))}
        <div className={styles.facts} data-vt-part="facts">
          {business.details?.hours && <BusinessHoursSheet details={business.details} />}
          {Boolean(business.reviews?.count) &&
            (preview ? (
              <span className={styles.reviewLink}>
                <BusinessRating summary={business.reviews} inline />
              </span>
            ) : (
              <a className={styles.reviewLink} href="#recenzije">
                <BusinessRating summary={business.reviews} inline />
              </a>
            ))}
        </div>
        <div className={styles.quickActions} data-vt-part="actions">
          {links.phone ? (
            <a
              className={styles.secondary}
              href={links.phone}
              onClick={preview ? undefined : () => sendTouch(business.id, "call")}
            >
              <Icon name="phone" />
              {t("Pozovi")}
            </a>
          ) : links.email ? (
            <a className={styles.secondary} href={links.email} aria-label={t("Pošalji email")}>
              <Icon name="mail" />
              {t("Email")}
            </a>
          ) : (
            links.website && (
              <a
                className={styles.secondary}
                href={links.website}
                aria-label={t("Web stranica")}
                target="_blank"
                rel="noopener noreferrer"
                onClick={preview ? undefined : () => sendTouch(business.id, "web")}
              >
                <Icon name="external" />
                Web
              </a>
            )
          )}
          {contactMessage && (
            <Link
              className={styles.primary}
              href={contactMessage}
              onClick={preview ? undefined : () => sendTouch(business.id, "message")}
            >
              <Icon name="message" /> {t("Poruka")}
            </Link>
          )}
          {driving && !preview ? (
            <Link
              className={styles.secondary}
              href={`/djelatnosti/${business.id}/uputstva`}
              onClick={() => sendTouch(business.id, "map")}
            >
              <Icon name="route" />
              {t("Uputstva")}
            </Link>
          ) : driving ? (
            <a
              className={styles.secondary}
              href={driving}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="route" />
              {t("Uputstva")}
            </a>
          ) : (
            hasLocation && (
              <a className={styles.secondary} href="#business-location">
                <Icon name="pin" />
                {t("Lokacija")}
              </a>
            )
          )}
        </div>
        {actions && <div className={styles.extraActions}>{actions}</div>}
      </header>
      {sponsor}

      <div className={styles.layout}>
        <div className={styles.details}>
          {hasAbout && (
            <section
              className={styles.section}
              id="business-about"
              aria-labelledby="business-about-heading"
            >
              <div className={styles.sectionHeading}>
                <h2 id="business-about-heading">{t("O djelatnosti")}</h2>
              </div>
              <div className={styles.card} data-pad="">
                {business.description?.trim() && (
                  <p className={styles.description} dir="auto">
                    {business.description}
                  </p>
                )}
                <BusinessAmenities details={business.details} />
              </div>
            </section>
          )}

          {business.details?.hours?.length === 7 && business.details.timezone && (
            <section
              className={styles.section}
              id="business-hours"
              aria-labelledby="business-hours-heading"
            >
              <div className={styles.sectionHeading}>
                <h2 id="business-hours-heading">{t("Radno vrijeme")}</h2>
              </div>
              <div className={`${styles.card} ${styles.hoursCard}`}>
                <BusinessHours details={business.details} />
              </div>
            </section>
          )}

          {offerSections}
          {hasAppointments && (
            <section
              className={styles.appointments}
              id="business-appointments"
              aria-label={t("Termini")}
            >
              {children}
            </section>
          )}

          {gallery.length > 0 && (
            <section
              className={styles.section}
              id="business-gallery"
              aria-labelledby="business-gallery-heading"
            >
              <div className={styles.sectionHeading}>
                <h2 id="business-gallery-heading">{t("Galerija")}</h2>
              </div>
              <BusinessGallery key={business.id} businessId={business.id} photos={gallery} />
            </section>
          )}

          {hasLocation && (
            <section
              className={styles.section}
              id="business-location"
              aria-labelledby="business-location-heading"
            >
              <div className={styles.sectionHeading}>
                <h2 id="business-location-heading">{t("Lokacija")}</h2>
              </div>
              <div className={styles.card}>
                {point && <PublicProfileMap point={point} category={business.categoryName} />}
                <p className={styles.address} dir="auto">
                  {location}
                </p>
                {point && !preview ? (
                  // The way is shown inside the app; nothing here opens Google Maps.
                  <div className={styles.directions}>
                    <p>{t("Uputstva")}</p>
                    <div>
                      <Link
                        href={`/djelatnosti/${business.id}/uputstva?nacin=auto`}
                        onClick={() => sendTouch(business.id, "map")}
                      >
                        <Icon name="car" />
                        {t("Automobilom")}
                      </Link>
                      <Link
                        href={`/djelatnosti/${business.id}/uputstva`}
                        onClick={() => sendTouch(business.id, "map")}
                      >
                        <Icon name="pin" />
                        {t("Pješice")}
                      </Link>
                    </div>
                  </div>
                ) : (
                  (driving || walking) && (
                    <div className={styles.directions}>
                      <p>
                        {t("Upute na Google Mapsu")} <Icon name="external" />
                      </p>
                      <div>
                        {driving && (
                          <a href={driving} target="_blank" rel="noopener noreferrer">
                            <Icon name="car" />
                            {t("Automobilom")}
                            <Icon name="external" />
                          </a>
                        )}
                        {walking && (
                          <a href={walking} target="_blank" rel="noopener noreferrer">
                            <Icon name="pin" />
                            {t("Pješice")}
                            <Icon name="external" />
                          </a>
                        )}
                      </div>
                    </div>
                  )
                )}
              </div>
            </section>
          )}
          {!preview && <PartWatch id={business.id} />}
          {!preview && <BusinessReviews key={business.id} businessId={business.id} />}
        </div>

        {hasContact && (
          <aside
            className={styles.contact}
            id="business-contact"
            aria-labelledby="business-contact-heading"
          >
            <div className={styles.contactHeading}>
              <h2 id="business-contact-heading">{t("Kontakt")}</h2>
            </div>
            <div className={styles.card}>
              {links.phone && (
                <a
                  className={styles.contactRow}
                  href={links.phone}
                  onClick={preview ? undefined : () => sendTouch(business.id, "call")}
                >
                  <Icon name="phone" />
                  <span>
                    <small>{t("Telefon")}</small>
                    <strong>{displayPhone(business.contactPhone)}</strong>
                  </span>
                  <Icon name="chevron" />
                </a>
              )}
              {links.email && (
                <a className={styles.contactRow} href={links.email}>
                  <Icon name="mail" />
                  <span>
                    <small>{t("Email")}</small>
                    <strong>{business.contactEmail}</strong>
                  </span>
                  <Icon name="chevron" />
                </a>
              )}
              {links.website && (
                <a
                  className={styles.contactRow}
                  href={links.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={preview ? undefined : () => sendTouch(business.id, "web")}
                >
                  <Icon name="external" />
                  <span>
                    <small>{t("Web stranica")}</small>
                    <strong>{t("Posjeti stranicu")}</strong>
                  </span>
                  <Icon name="external" />
                </a>
              )}
              {!links.phone && !links.email && !links.website && contactMessage && (
                <Link
                  className={styles.contactRow}
                  href={contactMessage}
                  onClick={preview ? undefined : () => sendTouch(business.id, "message")}
                >
                  <Icon name="message" />
                  <span>{t("Pošalji poruku djelatnosti")}</span>
                  <Icon name="chevron" />
                </Link>
              )}
            </div>
          </aside>
        )}
      </div>
    </article>
  );
}
