"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { categoryIcon } from "../../lib/home";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { messageLink } from "../../lib/messaging";
import { localNumber } from "../../lib/number-format";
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
import { FavoriteButton } from "../favorites/FavoriteButton";
import { categoryToneClass } from "../home/category-tone";
import { HomeDistance } from "../home/HomeDistance";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { BusinessReviews } from "../reviews/BusinessReviews";
import { Sheet } from "../ui/Sheet";
import { VerificationBadge } from "../VerificationBadge";
import { sendTouch } from "../ViewBeacon";
import { BusinessAmenities, BusinessHours, BusinessOpenStatus } from "./BusinessDetails";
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
  booking,
}: {
  /**
   * The business takes appointments in the app: how many services it offers. A business that
   * instead takes requests for a stay or a vehicle passes `offer`: where its section is, the
   * button's word and what stands beside it.
   */
  booking?: {
    services: number;
    offer?: { href: string; label: string; summary: string; title: string; note: string };
  } | null;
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
      ? t("Lokacija je označena na karti.")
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
  // Every photo once, the cover first (prototype v5, .galerija): they turn at the top.
  const photos = [...(cover ? [cover] : []), ...gallery].filter(
    (image, index, all) => all.findIndex((other) => other.src === image.src) === index,
  );
  const [slide, setSlide] = useState(0);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [hoursOpen, setHoursOpen] = useState(false);
  const tone = categoryToneClass(business.categoryName ?? "");
  const kindIcon = categoryIcon(business.categoryName ?? "");
  const rated = Boolean(business.reviews?.count);
  const reviewCount = business.reviews?.count ?? 0;
  const description = business.description?.trim() ?? "";
  // "Prikaži više" only where three lines would cut the text.
  const longAbout = description.length > 180 || description.split("\n").length > 3;
  const live = !preview && backHref !== null;
  const directionsHref =
    driving && !preview
      ? `/djelatnosti/${business.id}/uputstva`
      : hasLocation
        ? "#business-location"
        : null;
  const services = booking?.services ?? 0;
  const offer = booking?.offer;
  const servicesText = t(
    bosnianForm(services, msg("{n} usluga"), msg("{n} usluge"), msg("{n} usluga")),
    { n: services },
  );

  return (
    <article
      aria-label={t("Poslovni profil")}
      className={`${styles.profile} ${tone}`}
      data-design="business-profile"
      data-preview={preview || undefined}
      data-embedded={backHref === null || undefined}
    >
      <div
        className={styles.cover}
        data-design="business-cover"
        data-photo={photos.length > 0}
        data-vt-cover={business.id}
        data-vt-path={pathname}
      >
        {photos.length ? (
          <section
            className={styles.track}
            tabIndex={photos.length > 1 ? 0 : undefined}
            aria-roledescription={photos.length > 1 ? t("galerija") : undefined}
            aria-label={
              photos.length > 1
                ? t("Fotografije: {i} od {n}. Povuci ili koristi strelice.", {
                    i: slide + 1,
                    n: photos.length,
                  })
                : t("Fotografije")
            }
            onScroll={(event) => {
              const track = event.currentTarget;
              const index = Math.round(Math.abs(track.scrollLeft) / Math.max(1, track.clientWidth));
              if (index !== slide) setSlide(Math.min(photos.length - 1, index));
            }}
          >
            {photos.map((image, index) => (
              <div key={image.src} className={styles.slide}>
                <Image
                  src={image.src}
                  data-design={index === 0 ? "business-photo" : undefined}
                  alt={t(image.alt)}
                  fill
                  sizes="(max-width: 760px) 100vw, 1160px"
                  loading={index === 0 ? "eager" : "lazy"}
                  fetchPriority={index === 0 ? "high" : undefined}
                  unoptimized
                />
              </div>
            ))}
          </section>
        ) : (
          <div className={styles.noPhoto}>
            <Icon name={kindIcon} />
            <p>{t("Djelatnost još nema fotografija")}</p>
          </div>
        )}
        {photos.length > 1 && (
          <span className={styles.counter} aria-hidden="true">
            <bdi dir="ltr">
              {slide + 1} / {photos.length}
            </bdi>
          </span>
        )}
        <div className={styles.coverBar} data-vt-part="cover-bar">
          {backHref !== null && (
            <Link
              className={styles.round}
              href={backHref}
              data-vt-own=""
              onClick={(event) => {
                // Back to the list: the cover shrinks into its card there (AnimKartica).
                if (!isPlainClick(event, event.currentTarget.getAttribute("target"))) return;
                const cover = event.currentTarget.closest<HTMLElement>("[data-vt-cover]");
                if (!cover) return;
                const started = returnToCard({
                  businessId: business.id,
                  cover,
                  update: () => router.push(backHref),
                });
                if (started) event.preventDefault();
              }}
              aria-label={
                backHref.startsWith("/pretraga?") ? t("Nazad na rezultate") : t("Sve djelatnosti")
              }
            >
              <Icon name="chevron" />
            </Link>
          )}
          {!preview && (
            <div className={styles.coverActions}>
              <ShareButton
                title={business.title}
                path={`/djelatnosti/${business.id}`}
                className={styles.round}
                statusClassName={styles.shareStatus}
              />
              <FavoriteButton
                businessId={business.id}
                title={business.title}
                compact
                look="round"
              />
            </div>
          )}
        </div>
      </div>

      <div className={styles.layout}>
        <div className={styles.details}>
          <header className={styles.identity} data-vt-part="identity">
            <div className={styles.titleBlock} data-vt-part="title">
              <Title>
                <bdi>{business.title}</bdi>
                {business.verified && <VerificationBadge kind="business" />}
              </Title>
              {business.sisterLed ? (
                <div className={sisterStyles.line}>
                  <SisterLedPill />
                  {summaryLine}
                </div>
              ) : (
                summaryLine
              )}
              {(business.details?.hours || point) && (
                <p className={styles.summary} data-line="facts">
                  {business.details?.hours && (
                    <BusinessOpenStatus details={business.details} inline />
                  )}
                  {point && (
                    <span className={styles.distance}>
                      <HomeDistance
                        latitude={point.latitude}
                        longitude={point.longitude}
                        prefix=""
                      />
                    </span>
                  )}
                </p>
              )}
              {kindsLine}
            </div>

            {(rated || taxonomy) && (
              <div className={styles.stats} data-vt-part="facts" data-rated={rated || undefined}>
                {rated && (
                  <a className={styles.stat} href={preview ? undefined : "#recenzije"}>
                    <BusinessRating summary={business.reviews} stat />
                  </a>
                )}
                {taxonomy && (
                  <p className={`${styles.stat} ${styles.statKind}`}>
                    <Icon name={kindIcon} />
                    <span>{taxonomy}</span>
                  </p>
                )}
                {rated && (
                  <p className={styles.stat} aria-hidden="true">
                    <strong>{localNumber(locale, reviewCount)}</strong>
                    <span>{t("Recenzije")}</span>
                  </p>
                )}
              </div>
            )}

            <div className={styles.storyRow} data-vt-part="actions">
              {storyHref ? (
                <Link
                  href={storyHref}
                  className={styles.storyRing}
                  aria-label={t("Profilna slika: {ime}. Otvori Reels.", { ime: business.title })}
                  prefetch={false}
                >
                  <span className={styles.logo}>
                    <BusinessLogo src={logo?.src} alt="" sizes="50px" priority />
                  </span>
                </Link>
              ) : (
                <span className={styles.logoPlain}>
                  <span className={styles.logo}>
                    <BusinessLogo
                      src={logo?.src}
                      alt={logo ? t(logo.alt) : ""}
                      sizes="50px"
                      priority
                    />
                  </span>
                </span>
              )}
              <span className={styles.storyText}>
                <strong dir="auto">{business.title}</strong>
                {storyHref ? (
                  <span>{t("Pogledaj reels")}</span>
                ) : (
                  ownerPerson &&
                  (ownerPerson.open ? (
                    <Link href={`/ljudi/${ownerPerson.id}`} prefetch={false}>
                      {t("Vlasnik")}: <bdi>{ownerPerson.name}</bdi>
                    </Link>
                  ) : (
                    <span>
                      {t("Vlasnik")}: <bdi>{ownerPerson.name}</bdi>
                    </span>
                  ))
                )}
              </span>
              {contactMessage && (
                <Link
                  className={`ui-round ${styles.messageRound}`}
                  data-look="soft"
                  href={contactMessage}
                  aria-label={t("Pošalji poruku")}
                  onClick={preview ? undefined : () => sendTouch(business.id, "message")}
                >
                  <Icon name="message" />
                </Link>
              )}
            </div>
            {storyHref && ownerPerson && (
              <p className={styles.owner}>
                <Icon name="user" />
                {ownerPerson.open ? (
                  <Link href={`/ljudi/${ownerPerson.id}`} prefetch={false}>
                    {t("Vlasnik")}: <bdi>{ownerPerson.name}</bdi>
                  </Link>
                ) : (
                  <span>
                    {t("Vlasnik")}: <bdi>{ownerPerson.name}</bdi>
                  </span>
                )}
              </p>
            )}

            <div className={styles.info}>
              {booking ? (
                <a className={styles.infoRow} href={offer?.href ?? "#business-appointments"}>
                  <Icon name="calendar" />
                  <span className={styles.infoText}>
                    <strong>{offer?.title ?? t("Zakazivanje u aplikaciji")}</strong>
                    <span>
                      {offer?.note ??
                        t("Zahtjev odmah zauzima termin. Vlasnik ga potvrđuje ili odbija.")}
                    </span>
                  </span>
                </a>
              ) : (
                contactMessage && (
                  <Link className={styles.infoRow} href={contactMessage}>
                    <Icon name="message" />
                    <span className={styles.infoText}>
                      <strong>{t("Termine dogovara porukom")}</strong>
                      <span>{t("Termine ova djelatnost ne prima u aplikaciji")}</span>
                    </span>
                  </Link>
                )
              )}
              {hasLocation && directionsHref && (
                <Link
                  className={styles.infoRow}
                  href={directionsHref}
                  aria-label={`${t("Kako doći")}: ${shortLocation}`}
                  onClick={
                    directionsHref.startsWith("/") ? () => sendTouch(business.id, "map") : undefined
                  }
                >
                  <Icon name="pin" />
                  <span className={styles.infoText}>
                    <strong dir="auto">{shortLocation}</strong>
                    <span>{t("Kako doći")}</span>
                  </span>
                  <Icon name="chevron" />
                </Link>
              )}
              {business.details?.hours && (
                <>
                  <button
                    type="button"
                    className={styles.infoRow}
                    aria-haspopup="dialog"
                    onClick={() => setHoursOpen(true)}
                  >
                    <Icon name="clock" />
                    <span className={styles.infoText}>
                      <strong>{t("Radno vrijeme")}</strong>
                      <span>
                        <BusinessOpenStatus
                          details={business.details}
                          inline
                          unknown={t("Radno vrijeme")}
                        />
                      </span>
                    </span>
                    <Icon name="chevron" />
                  </button>
                  <Sheet
                    open={hoursOpen}
                    onClose={() => setHoursOpen(false)}
                    title={t("Radno vrijeme")}
                    closeLabel={t("Zatvori")}
                  >
                    <BusinessHours details={business.details} />
                  </Sheet>
                </>
              )}
              {links.phone && (
                <a
                  className={styles.infoRow}
                  href={links.phone}
                  onClick={preview ? undefined : () => sendTouch(business.id, "call")}
                >
                  <Icon name="phone" />
                  <span className={styles.infoText}>
                    <strong dir="ltr">{displayPhone(business.contactPhone)}</strong>
                    <span>{t("Pozovi")}</span>
                  </span>
                </a>
              )}
            </div>
            {actions && <div className={styles.extraActions}>{actions}</div>}
          </header>
          {sponsor}

          {hasAbout && (
            <section
              className={styles.section}
              id="business-about"
              aria-labelledby="business-about-heading"
            >
              <div className={styles.sectionHeading}>
                <h2 id="business-about-heading">{t("O djelatnosti")}</h2>
              </div>
              {description && (
                <p
                  className={styles.description}
                  id={`${business.id}-about`}
                  data-open={!longAbout || aboutOpen || undefined}
                  dir="auto"
                >
                  {business.description}
                </p>
              )}
              {description && longAbout && (
                <button
                  type="button"
                  className={styles.more}
                  aria-expanded={aboutOpen}
                  aria-controls={`${business.id}-about`}
                  onClick={() => setAboutOpen((value) => !value)}
                >
                  <span>{t(aboutOpen ? "Prikaži manje" : "Prikaži više")}</span>
                  {!aboutOpen && <Icon name="chevron" />}
                </button>
              )}
              <BusinessAmenities details={business.details} />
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
              <p className={styles.address} dir="auto">
                {location}
              </p>
              {point && <PublicProfileMap point={point} category={business.categoryName} />}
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
                      <Icon name="walk" />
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
                          <Icon name="walk" />
                          {t("Pješice")}
                          <Icon name="external" />
                        </a>
                      )}
                    </div>
                  </div>
                )
              )}
            </section>
          )}
          {!preview && <BusinessReviews key={business.id} businessId={business.id} />}
          {/* One report entry, at the end as drawn: a visitor reports a rule breach into the
              inspection queue; only the owner, who gets no rule report, keeps the support form. */}
          {!preview && (
            <section className={styles.reportSection}>
              <Link
                className={styles.reportLink}
                href={ruleReportHref ?? reportUrl("business", business.id)}
                prefetch={false}
              >
                <Icon name="shield" />
                {ruleReportHref ? t("Prijavi kršenje pravila") : t("Prijavi djelatnost")}
              </Link>
            </section>
          )}
        </div>

        {hasContact && (
          <aside
            className={styles.contact}
            id="business-contact"
            aria-labelledby="business-contact-heading"
          >
            {live && (booking || contactMessage) && (
              <div className={styles.contactCta}>
                {booking ? (
                  <a
                    className="button button-primary"
                    href={offer?.href ?? "#business-appointments"}
                  >
                    {offer?.label ?? t("Zakaži termin")}
                  </a>
                ) : (
                  contactMessage && (
                    <Link className="button button-primary" href={contactMessage}>
                      {t("Pošalji poruku")}
                    </Link>
                  )
                )}
                <p>
                  {booking
                    ? t("Bez plaćanja u aplikaciji")
                    : t("Termine ova djelatnost ne prima u aplikaciji")}
                </p>
              </div>
            )}
            <div className={styles.contactHeading}>
              <h2 id="business-contact-heading">{t("Kontakt")}</h2>
            </div>
            {links.phone && (
              <a className={styles.contactRow} href={links.phone}>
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
              <Link className={styles.contactRow} href={contactMessage}>
                <Icon name="message" />
                <span>{t("Pošalji poruku djelatnosti")}</span>
                <Icon name="chevron" />
              </Link>
            )}
          </aside>
        )}
      </div>

      {/* The phone's bar at the bottom (prototype v5, .traka-dno): book where the business takes
          appointments in the app, otherwise write to it. */}
      {live && (booking || contactMessage) && (
        <div className={styles.bottomBar} data-design="business-bottom-bar">
          <span className={styles.bottomText}>
            {booking ? (
              <>
                <strong>{offer?.summary ?? servicesText}</strong>
                <span>{t("Bez plaćanja u aplikaciji")}</span>
              </>
            ) : (
              <span>{t("Termine ova djelatnost ne prima u aplikaciji")}</span>
            )}
          </span>
          {booking ? (
            <a className="button button-primary" href={offer?.href ?? "#business-appointments"}>
              {offer?.label ?? t("Zakaži termin")}
            </a>
          ) : (
            contactMessage && (
              <Link
                className="button button-primary"
                href={contactMessage}
                onClick={() => sendTouch(business.id, "message")}
              >
                {t("Pošalji poruku")}
              </Link>
            )
          )}
        </div>
      )}
    </article>
  );
}
