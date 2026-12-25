"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { previousIs } from "../../lib/back-navigation";
import { categoryKind } from "../../lib/category-look";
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
import { FavoriteButton } from "../favorites/FavoriteButton";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { BusinessReviews } from "../reviews/BusinessReviews";
import { VerificationBadge } from "../VerificationBadge";
import { PartWatch, sendTouch } from "../ViewBeacon";
import { BusinessAmenities, BusinessHoursRow, BusinessHoursSheet } from "./BusinessDetails";
import { BusinessGallery } from "./BusinessGallery";
import { BusinessLogo } from "./BusinessLogo";
import { BusinessRating } from "./BusinessRating";
import { CategoryMark } from "./CategoryMark";
import { NewTag, sinceLabel } from "./NewTag";
import { PublicProfileMap } from "./PublicProfileMap";
import styles from "./public-profile.module.css";
import { ShareButton } from "./ShareButton";
import { SisterLedPill } from "./SisterLedPill";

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
  newSince,
  mainAction,
}: {
  /** The day a new business opened its page here; it hangs the "Novo" tag. */
  newSince?: string;
  /** What the business does through the app: the wide button at the bottom of a phone. */
  mainAction?: { label: string; href: string };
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
  // main category; then the city. The street stands in its own row, the whole address on the map.
  const kindName = business.subcategoryName || business.categoryName;
  const street = [business.addressLine?.trim(), business.city?.trim()].filter(Boolean).join(", ");
  const photo = safeBusinessImage(business.image, preview);
  const logo = safeBusinessImage(business.logo, preview);
  const gallery = (business.gallery ?? []).slice(0, 8).flatMap((image) => {
    const safe = safeBusinessImage(image, preview);
    return safe ? [safe] : [];
  });
  const cover = photo && photo.src !== logo?.src ? photo : gallery[0];
  const hasAppointments = Boolean(children);
  const hasAbout = Boolean(business.description?.trim() || business.details?.amenities.length);
  // "Samo za žene" is the owner's own statement: a plain tag, never a badge.
  const womenOnly = business.womenOnlyService === true;
  const summary = [kindName ? t(kindName) : "", business.city?.trim()].filter(Boolean).join(" · ");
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
  const hasContact = Boolean(
    ownerPerson || links.phone || links.email || links.website || contactMessage,
  );
  const call = !preview ? () => sendTouch(business.id, "call") : undefined;
  const write = !preview ? () => sendTouch(business.id, "message") : undefined;
  // The bar at the bottom of a phone, as in the app: the main thing wide, the rest beside it.
  const bar =
    !preview &&
    backHref !== null &&
    (mainAction ?? (links.phone ? "call" : contactMessage ? "message" : null));
  const logoMark = logo ? (
    <BusinessLogo src={logo.src} alt={storyHref ? "" : t(logo.alt)} sizes="54px" priority />
  ) : (
    <span aria-hidden="true">{business.title.trim().slice(0, 1).toUpperCase()}</span>
  );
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
          <span className={styles.noPhoto} data-kat={categoryKind(business.categoryName)}>
            <CategoryMark name={business.categoryName} className={styles.kindMark} />
          </span>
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
            <div className={styles.coverActions}>
              <FavoriteButton businessId={business.id} title={business.title} compact />
            </div>
          )}
        </div>
      </div>

      <header className={styles.identity} data-vt-part="identity">
        <div className={styles.identityTop} data-vt-part="title">
          {storyHref ? (
            <Link
              href={storyHref}
              className={styles.logo}
              data-story=""
              aria-label={t("Pogledaj Reels")}
              prefetch={false}
            >
              {logoMark}
            </Link>
          ) : (
            <div className={styles.logo}>{logoMark}</div>
          )}
          <div className={styles.title}>
            <Title>
              <bdi>{business.title}</bdi>
              {business.verified && <VerificationBadge kind="business" />}
            </Title>
            {summary && (
              <p className={styles.summary}>
                <bdi>{summary}</bdi>
              </p>
            )}
          </div>
          {newSince && <NewTag className={styles.newTag} />}
        </div>
        {kindsLine}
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
          {newSince && <span>{t(sinceLabel(newSince))}</span>}
          {business.sisterLed && <SisterLedPill />}
          {womenOnly && <span>{t("Samo za žene")}</span>}
        </div>
        {actions && <div className={styles.extraActions}>{actions}</div>}
      </header>
      <div className={styles.quickActions} data-vt-part="actions" data-bar={bar ? "" : undefined}>
        {links.phone && (
          <a className={styles.secondary} data-wide="" href={links.phone} onClick={call}>
            <Icon name="phone" />
            {t("Pozovi")}
          </a>
        )}
        {contactMessage && (
          <Link className={styles.secondary} data-wide="" href={contactMessage} onClick={write}>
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
            {t("Upute")}
          </Link>
        ) : (
          driving && (
            <a
              className={styles.secondary}
              href={driving}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="route" />
              {t("Upute")}
            </a>
          )
        )}
        {!preview && (
          <ShareButton
            title={business.title}
            path={`/djelatnosti/${business.id}`}
            className={styles.secondary}
            statusClassName={styles.shareStatus}
            labelled
          />
        )}
        {mainAction && bar && (
          <Link className={styles.primary} data-wide="" href={mainAction.href}>
            {mainAction.label}
          </Link>
        )}
      </div>
      {sponsor}

      <div className={styles.layout}>
        <div className={styles.intro}>
          <BusinessHoursRow details={business.details} address={street} />
          {gallery.length > 0 && (
            <section id="business-gallery" aria-label={t("Galerija")}>
              <BusinessGallery key={business.id} businessId={business.id} photos={gallery} />
            </section>
          )}
          {hasAbout && (
            <section className={styles.about} id="business-about" aria-label={t("O djelatnosti")}>
              {business.description?.trim() && (
                <p className={styles.description} dir="auto">
                  {business.description}
                </p>
              )}
              <BusinessAmenities details={business.details} />
            </section>
          )}
        </div>

        {hasContact && (
          <aside className={styles.contact} id="business-contact" aria-label={t("Kontakt")}>
            {ownerPerson &&
              (ownerPerson.open ? (
                <Link
                  className={styles.contactRow}
                  href={`/ljudi/${ownerPerson.id}`}
                  prefetch={false}
                >
                  <Icon name="user" />
                  <strong>
                    {t("Vlasnik")}: <bdi>{ownerPerson.name}</bdi>
                  </strong>
                  <Icon name="chevron" />
                </Link>
              ) : (
                <p className={styles.contactRow}>
                  <Icon name="user" />
                  <strong>
                    {t("Vlasnik")}: <bdi>{ownerPerson.name}</bdi>
                  </strong>
                </p>
              ))}
            {links.phone && (
              <a className={styles.contactRow} href={links.phone} onClick={call}>
                <Icon name="phone" />
                <span>
                  <strong>{displayPhone(business.contactPhone)}</strong>
                  <small>{t("Telefon")}</small>
                </span>
                <Icon name="chevron" />
              </a>
            )}
            {links.email && (
              <a className={styles.contactRow} href={links.email}>
                <Icon name="mail" />
                <span>
                  <strong>{business.contactEmail}</strong>
                  <small>{t("Email")}</small>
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
                <Icon name="globe" />
                <span>
                  <strong>{t("Web stranica")}</strong>
                  <small>{t("Posjeti stranicu")}</small>
                </span>
                <Icon name="chevron" />
              </a>
            )}
            {!links.phone && !links.email && !links.website && contactMessage && (
              <Link className={styles.contactRow} href={contactMessage} onClick={write}>
                <Icon name="message" />
                <strong>{t("Pošalji poruku djelatnosti")}</strong>
                <Icon name="chevron" />
              </Link>
            )}
          </aside>
        )}

        <div className={styles.details}>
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

          {point && (
            <section
              className={styles.section}
              id="business-location"
              aria-labelledby="business-location-heading"
            >
              <div className={styles.sectionHeading}>
                <h2 id="business-location-heading">{t("Lokacija")}</h2>
              </div>
              <div className={styles.card}>
                <PublicProfileMap point={point} category={business.categoryName} />
                <p className={styles.address} dir="auto">
                  {location}
                </p>
                {!preview && (
                  // The way is shown inside the app; nothing here opens Google Maps.
                  <div className={styles.directions}>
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
                )}
              </div>
            </section>
          )}
          {!preview && <PartWatch id={business.id} />}
          {!preview && <BusinessReviews key={business.id} businessId={business.id} />}
        </div>
      </div>
      {/* One report entry: a visitor reports a rule breach into the inspection queue; only the
          owner, who gets no rule report, keeps the support form. */}
      {!preview && (
        <Link
          className={styles.report}
          href={ruleReportHref ?? reportUrl("business", business.id)}
          prefetch={false}
        >
          {ruleReportHref ? t("Prijavi kršenje pravila") : t("Prijavi djelatnost")}
        </Link>
      )}
      {bar && (
        <nav className={styles.bar} aria-label={t("Kontakt")}>
          {links.phone && bar !== "call" && (
            <a href={links.phone} aria-label={t("Pozovi")} onClick={call}>
              <Icon name="phone" />
            </a>
          )}
          {contactMessage && bar !== "message" && (
            <Link href={contactMessage} aria-label={t("Poruka")} onClick={write}>
              <Icon name="message" />
            </Link>
          )}
          {bar === "call" ? (
            <a href={links.phone ?? undefined} data-main="" onClick={call}>
              {t("Pozovi")}
            </a>
          ) : bar === "message" ? (
            <Link href={contactMessage ?? "#"} data-main="" onClick={write}>
              {t("Poruka")}
            </Link>
          ) : (
            <Link href={bar.href} data-main="">
              {bar.label}
            </Link>
          )}
        </nav>
      )}
    </article>
  );
}
