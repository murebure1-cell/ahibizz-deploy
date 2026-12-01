import Form from "next/form";
import Image from "next/image";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import type { HomeCategory } from "../../lib/home";
import { msg, type Translate, translator } from "../../lib/i18n/translate";
import {
  defaultVisualDesign,
  type HomeSectionId,
  homeCoverId,
  homeCoverPhotos,
  type VisualDesign,
} from "../../lib/visual-design";
import { Icon, type IconName } from "../Icon";
import { HomeCategories } from "./HomeCategories";
import { HomeLogoMarquee } from "./HomeLogoMarquee";
import { HomeRail } from "./HomeRail";
import { HomeSeeAll } from "./HomeSeeAll";
import { HomeWebHero } from "./HomeWebHero";
import styles from "./home.module.css";

export function HomeBusinessRail({
  cards,
  label,
  expanded = false,
}: {
  cards: ReactNode[];
  label: string;
  expanded?: boolean;
}) {
  return expanded ? (
    <div className={`${styles.nearbyGrid} ${styles.fullWidth}`}>{cards}</div>
  ) : (
    <HomeRail listings label={label} className={styles.businessGrid}>
      {cards}
    </HomeRail>
  );
}

export function HomeEmptyState({
  children,
  icon = "shop",
}: {
  children: ReactNode;
  icon?: IconName;
}) {
  return (
    <div className={styles.empty}>
      <span>
        <Icon name={icon} />
      </span>
      <p>{children}</p>
    </div>
  );
}

export function HomeListingsSection({
  title,
  href,
  kind,
  sub,
  children,
  t = translator("bs"),
}: {
  t?: Translate;
  title: string;
  href?: string;
  kind: "featured" | "newest";
  /** A quiet line under the heading, on the wide web home only. */
  sub?: string;
  children: ReactNode;
}) {
  const id = `home-${kind}-heading`;
  return (
    <section
      className={`${styles.container} ${styles.section}`}
      data-design={`home-${kind}`}
      aria-labelledby={id}
    >
      <div className={styles.sectionHeading}>
        {sub ? (
          <div>
            <h2 id={id}>{title}</h2>
            <p className={`${styles.sectionSub} ${styles.webOnly}`}>{sub}</p>
          </div>
        ) : (
          <h2 id={id}>{title}</h2>
        )}
        {href && (
          <>
            <span className={styles.phoneOnly}>
              <Link href={href} className={styles.subtleLink}>
                {t("Sve djelatnosti")}
              </Link>
            </span>
            <span className={styles.webOnly}>
              <HomeSeeAll href={href} t={t} />
            </span>
          </>
        )}
      </div>
      {children}
    </section>
  );
}

export function HomeNearbySection({
  title,
  mapLabel,
  control,
  before,
  children,
}: {
  title: string;
  /** The name of the link to the map; without it the heading stands alone. */
  mapLabel?: string;
  control?: ReactNode;
  before?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      className={`${styles.container} ${styles.section} ${styles.nearbySection}`}
      aria-labelledby="nearby-heading"
      data-design="home-nearby"
    >
      <div className={styles.sectionHeading}>
        <h2 id="nearby-heading">{title}</h2>
        {mapLabel && (
          <Link href="/mapa" className={styles.subtleLink}>
            {mapLabel}
          </Link>
        )}
      </div>
      {control}
      {before}
      <div className={styles.nearbyGrid}>{children}</div>
    </section>
  );
}

/** The live directory and the isolated fixture use one visual surface with separate data adapters. */
export function HomeSurface({
  design = defaultVisualDesign(),
  searchAction,
  placeField,
  place = "",
  categories = [],
  discovery,
  featured,
  featuredHref,
  newest = [],
  nearby,
  nearbyControl,
  nearbyBefore,
  slots,
  after,
  heroCount,
  heroAside,
  categoryTiles,
  t = translator("bs"),
}: {
  t?: Translate;
  design?: VisualDesign;
  searchAction: "/pretraga";
  placeField: "mjesto" | "place";
  place?: string;
  categories?: readonly HomeCategory[];
  discovery?: ReactNode;
  featured?: ReactNode[];
  featuredHref?: string;
  newest?: ReactNode[];
  nearby?: ReactNode;
  nearbyControl?: ReactNode;
  nearbyBefore?: ReactNode;
  /**
   * The live sections by id (see homeSections): categories, featured, newest, nearby, the
   * category rows and the administration's banner. A section without a slot keeps its fixture.
   */
  slots?: Partial<Record<HomeSectionId, ReactNode>>;
  after?: ReactNode;
  /** The wide web hero's count pill; without it the pill is left out. */
  heroCount?: ReactNode;
  /** Beside the wide web hero: a free slot today or a featured business. */
  heroAside?: ReactNode;
  /** The wide web home's category tiles under the hero. */
  categoryTiles?: ReactNode;
}) {
  const titles = design.sectionTitles ?? {};
  const featuredTitle = t(titles.featured || msg("Istaknute djelatnosti"));
  const newestTitle = t(titles.newest || msg("Novi na AhiBizzu"));
  const heroTitle = t(design.heroTitle);
  const sections: Record<string, ReactNode> = {
    ...slots,
    // The wide web home shows its tiles under the hero instead of this strip of chips.
    categories: (
      <div className={styles.phoneOnly}>
        {slots?.categories ?? (
          <HomeCategories
            t={t}
            categories={categories}
            title={titles.categories ? t(titles.categories) : undefined}
          />
        )}
      </div>
    ),
    featured:
      slots?.featured ??
      (featured?.length ? (
        <HomeListingsSection kind="featured" title={featuredTitle} href={featuredHref} t={t}>
          <HomeBusinessRail label={featuredTitle} cards={featured} />
        </HomeListingsSection>
      ) : null),
    newest:
      slots?.newest ??
      (newest.length ? (
        <HomeListingsSection kind="newest" title={newestTitle} t={t}>
          <HomeBusinessRail label={newestTitle} cards={newest} />
        </HomeListingsSection>
      ) : null),
    reels: discovery && (
      <div
        className={`${styles.container} ${styles.reelStrip} ${styles.reelGrid}`}
        data-design="home-reels"
      >
        {discovery}
      </div>
    ),
    nearby: slots?.nearby ?? (
      <HomeNearbySection
        title={t(titles.nearby || msg("U blizini"))}
        mapLabel={t("Karta")}
        control={nearbyControl}
        before={nearbyBefore}
      >
        {nearby}
      </HomeNearbySection>
    ),
    logos: <HomeLogoMarquee title={titles.logos ? t(titles.logos) : undefined} t={t} />,
  };

  // "Istaknute djelatnosti" and "U blizini" stand side by side on the wide home when the
  // published order keeps them together; on a phone the pair is no box at all.
  const order = design.homeOrder;
  const blocks: ReactNode[] = [];
  for (let index = 0; index < order.length; index++) {
    const id = order[index] ?? "";
    const next = order[index + 1];
    if ((id === "featured" && next === "nearby") || (id === "nearby" && next === "featured")) {
      blocks.push(
        <div key="featured-nearby" className={styles.featuredPair}>
          {sections[id]}
          {sections[next ?? ""]}
        </div>,
      );
      index++;
      continue;
    }
    blocks.push(<Fragment key={id}>{sections[id]}</Fragment>);
  }

  return (
    <main id="glavni-sadrzaj" className={styles.home} data-opening>
      <div className={styles.phoneOnly}>
        <section className={styles.hero} aria-labelledby="home-title" data-design="home-hero">
          <Image
            className={styles.heroPhoto}
            data-design="home-photo"
            src={homeCoverPhotos[homeCoverId(design.heroImage)].src}
            alt=""
            fill
            sizes="(min-width: 1000px) 1px, 100vw"
            fetchPriority="high"
          />
          <div className={`${styles.container} ${styles.heroContent}`} data-opening-part="greeting">
            <h1 id="home-title" data-design="home-title">
              {heroTitle}
            </h1>
            {design.heroSubtitle && <p className={styles.heroSubtitle}>{t(design.heroSubtitle)}</p>}
          </div>
        </section>
        {/* The field sits on the photo's lower edge: what to find on the left, where on the right. */}
        <div className={styles.container}>
          <Form action={searchAction} className={styles.search} data-design="home-search">
            <button
              type="submit"
              className={styles.searchSubmit}
              aria-label={t("Pretraži djelatnosti")}
              data-design="home-search-submit"
            >
              <Icon name="search" />
            </button>
            <label className={styles.searchQuery}>
              <span className={styles.srOnly}>{t("Naziv ili usluga")}</span>
              <input type="search" name="q" placeholder={t("Šta tražiš?")} maxLength={120} />
            </label>
            <label className={styles.searchPlace}>
              <Icon name="pin" />
              <span className={styles.srOnly}>{t("Grad ili mjesto")}</span>
              <input
                name={placeField}
                placeholder={t("Grad")}
                defaultValue={place}
                maxLength={100}
                autoComplete="address-level2"
              />
            </label>
          </Form>
        </div>
      </div>
      <div className={`${styles.webOnly} ${styles.container} ${styles.webTop}`}>
        <HomeWebHero
          title={heroTitle}
          place={place}
          placeField={placeField}
          searchAction={searchAction}
          count={heroCount}
          aside={heroAside}
          t={t}
        />
        {categoryTiles}
      </div>
      {blocks}
      {after}
    </main>
  );
}
