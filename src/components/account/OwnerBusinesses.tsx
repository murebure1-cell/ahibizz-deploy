"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { AccountOverviewFacts } from "../../lib/account-overview";
import type { BusinessListView } from "../../lib/owner-business-list";
import { membershipPath } from "../../lib/packages";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { MembershipTitle } from "../membership/MembershipTitle";
import styles from "./owner-businesses.module.css";

export type BusinessState = {
  label: string;
  status: "draft" | "pending" | "published" | "archived" | "suspended";
};

/** The category's colour from the palette (globals.css `--kat-*`), neutral when it has none. */
export function categoryDot(slug: string | undefined): CSSProperties | undefined {
  return slug && /^[a-z0-9-]+$/.test(slug)
    ? ({ "--dot": `var(--kat-${slug}, var(--ui-text-secondary))` } as CSSProperties)
    : undefined;
}

/**
 * "2 od 3 · Članarina Startup" above the owner's businesses (prototype "djelatnosti"): how many
 * of the membership's places are taken, a segment for each, and the way to the membership.
 */
export function BusinessQuota({ facts }: { facts: AccountOverviewFacts | null | undefined }) {
  const { t, locale } = useI18n();
  if (facts === undefined) return <div className={`${styles.quota} ui-skeleton`} aria-hidden />;
  if (!facts?.package || facts.businessLimit === null) return null;
  const numbers = new Intl.NumberFormat(locale === "bs" ? "de-DE" : locale, {
    numberingSystem: "latn",
  });
  const segments = Math.min(facts.businessLimit, 10);
  return (
    <section className={styles.quota} aria-label={t("Članarina")}>
      <div className={styles.quotaText}>
        <strong>
          {t("{count} od {limit}", {
            count: numbers.format(facts.businesses),
            limit: numbers.format(facts.businessLimit),
          })}
        </strong>
        <span>
          <MembershipTitle pack={facts.package} />
        </span>
        <span className={styles.meter} aria-hidden="true">
          {Array.from({ length: segments }, (_, index) => (
            <i
              // biome-ignore lint/suspicious/noArrayIndexKey: the segments are fixed places.
              key={index}
              data-full={index < facts.businesses ? "" : undefined}
            />
          ))}
        </span>
      </div>
      {facts.billing && (
        <Link href={membershipPath} className={styles.textButton} prefetch={false}>
          {t("Članarina")}
        </Link>
      )}
    </section>
  );
}

export function StateChip({ state }: { state: BusinessState }) {
  return (
    <span className={styles.state} data-status={state.status}>
      {state.label}
    </span>
  );
}

/** The owner's photo cards: one under another on the phone, two side by side on a computer. */
export function BusinessCards({ children }: { children: ReactNode }) {
  return (
    <div className={styles.cards} data-design="owner-businesses">
      {children}
    </div>
  );
}

/** One of the owner's businesses as a photo card: the photo, its state, the name and the place. */
export function BusinessPhotoCard({
  id,
  title,
  photo,
  monogram,
  state,
  category,
  categorySlug,
  city,
  disabled,
  onOpen,
}: {
  id: string;
  title: string;
  photo: string | null;
  monogram: string;
  state: BusinessState | null;
  category: string;
  categorySlug?: string;
  city?: string | null;
  disabled?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      id={id}
      className={styles.card}
      disabled={disabled}
      onClick={onOpen}
      data-design="owner-business-card"
    >
      <span className={styles.photo}>
        {photo ? (
          <Image src={photo} alt="" fill sizes="(min-width: 761px) 600px, 100vw" unoptimized />
        ) : (
          <span className={styles.monogram} aria-hidden="true">
            {monogram}
          </span>
        )}
        {state && <StateChip state={state} />}
      </span>
      <span className={styles.name} dir="auto">
        {title}
      </span>
      <BusinessMeta category={category} categorySlug={categorySlug} city={city} />
    </button>
  );
}

/**
 * Above the owner's businesses (fifth version; Airbnb's "Your listings" as the model): a search
 * over the loaded list and the choice between photo cards and a compact list.
 */
export function BusinessListControls({
  query,
  view,
  onQuery,
  onView,
}: {
  query: string;
  view: BusinessListView;
  onQuery: (query: string) => void;
  onView: (view: BusinessListView) => void;
}) {
  const { t } = useI18n();
  return (
    <div className={styles.controls}>
      <search className={styles.search} aria-label={t("Pretraga djelatnosti")}>
        <Icon name="search" aria-hidden="true" />
        <input
          type="search"
          enterKeyHint="search"
          maxLength={120}
          aria-label={t("Pretraži djelatnosti")}
          placeholder={t("Naziv, grad ili kategorija")}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
        {query && (
          <button
            type="button"
            className={styles.clear}
            aria-label={t("Očisti pretragu")}
            onClick={() => onQuery("")}
          >
            <Icon name="close" />
          </button>
        )}
      </search>
      {/* biome-ignore lint/a11y/useSemanticElements: Two pressed buttons, not a form's fieldset. */}
      <div className={styles.views} role="group" aria-label={t("Prikaz")}>
        <button
          type="button"
          className={styles.view}
          aria-label={t("Kartice")}
          aria-pressed={view === "cards"}
          onClick={() => onView("cards")}
        >
          <Icon name="grid" />
        </button>
        <button
          type="button"
          className={styles.view}
          aria-label={t("Lista")}
          aria-pressed={view === "list"}
          onClick={() => onView("list")}
        >
          <Icon name="menu" />
        </button>
      </div>
    </div>
  );
}

/** The owner's businesses as a compact list: one row each, under one another on every screen. */
export function BusinessRows({ children }: { children: ReactNode }) {
  return (
    <div className={styles.rows} data-design="owner-businesses" data-view="list">
      {children}
    </div>
  );
}

/** One business as a row: a small photo, the name, the category and the place, its state. */
export function BusinessRow({
  id,
  title,
  photo,
  monogram,
  state,
  category,
  categorySlug,
  city,
  disabled,
  onOpen,
}: {
  id: string;
  title: string;
  photo: string | null;
  monogram: string;
  state: BusinessState | null;
  category: string;
  categorySlug?: string;
  city?: string | null;
  disabled?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      id={id}
      className={styles.row}
      disabled={disabled}
      onClick={onOpen}
      data-design="owner-business-row"
    >
      <span className={styles.thumb}>
        {photo ? (
          <Image src={photo} alt="" fill sizes="72px" unoptimized />
        ) : (
          <span className={styles.monogram} aria-hidden="true">
            {monogram}
          </span>
        )}
      </span>
      <span className={styles.rowText}>
        <span className={styles.rowName} dir="auto">
          {title}
        </span>
        <BusinessMeta category={category} categorySlug={categorySlug} city={city} />
        {state && <StateChip state={state} />}
      </span>
      <Icon name="chevron" className={styles.rowChevron} aria-hidden="true" />
    </button>
  );
}

function BusinessMeta({
  category,
  categorySlug,
  city,
  children,
}: {
  category: string;
  categorySlug?: string;
  city?: string | null;
  children?: ReactNode;
}) {
  const place = [category, city?.trim()].filter(Boolean).join(" · ");
  return (
    <span className={styles.meta}>
      {children}
      {place && (
        <span className={styles.place} style={categoryDot(categorySlug)}>
          {!children && <span className={styles.dot} aria-hidden="true" />}
          <span dir="auto">{place}</span>
        </span>
      )}
    </span>
  );
}

/**
 * The top of one business (prototype "djelatnost"): its photos side by side, its name, its state
 * with the category and the place.
 */
export function BusinessHead({
  title,
  photos,
  monogram,
  state,
  category,
  city,
  onBack,
  publicHref,
}: {
  title: string;
  photos: string[];
  monogram: string;
  state: ReactNode;
  category: string;
  city?: string | null;
  onBack: () => void;
  publicHref?: string;
}) {
  const { t } = useI18n();
  return (
    <div className={styles.head}>
      <div className={styles.bar}>
        <button type="button" className={styles.barButton} onClick={onBack} aria-label={t("Nazad")}>
          <Icon name="chevron" className={styles.back} />
        </button>
        {publicHref && (
          <Link
            href={publicHref}
            className={styles.barButton}
            aria-label={t("Javni profil")}
            prefetch={false}
          >
            <Icon name="eye" />
          </Link>
        )}
      </div>
      <div className={styles.strip} data-single={photos.length < 2 || undefined}>
        {photos.length > 0 ? (
          photos.map((photo, index) => (
            <span key={photo} className={styles.stripPhoto}>
              <Image
                src={photo}
                alt={index === 0 ? t("Naslovna fotografija") : ""}
                fill
                sizes="(min-width: 761px) 520px, 80vw"
                unoptimized
              />
            </span>
          ))
        ) : (
          <span className={`${styles.stripPhoto} ${styles.monogram}`} aria-hidden="true">
            {monogram}
          </span>
        )}
      </div>
      <h1 className={styles.title} dir="auto" tabIndex={-1}>
        {title}
      </h1>
      <BusinessMeta category={category} city={city}>
        {state}
      </BusinessMeta>
    </div>
  );
}

/** Under the list: the archived businesses and a fresh read, quiet beside the cards. */
export function ListTools({
  archived,
  disabled,
  onArchived,
  onRefresh,
}: {
  archived: boolean;
  disabled: boolean;
  onArchived: (archived: boolean) => void;
  onRefresh: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className={styles.tools}>
      <button
        type="button"
        className="ui-pill"
        aria-pressed={archived}
        disabled={disabled}
        onClick={() => onArchived(!archived)}
      >
        {t("Arhivirane")}
      </button>
      <button type="button" className={styles.textButton} disabled={disabled} onClick={onRefresh}>
        {t("Osvježi")}
      </button>
    </div>
  );
}
