import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import type { HomeCategory } from "../../lib/home";
import { bosnian, msg, type Translate } from "../../lib/i18n/translate";
import {
  defaultVisualDesign,
  type HomeSectionId,
  type VisualDesign,
} from "../../lib/visual-design";
import { Icon, type IconName } from "../Icon";
import { HomeCategories } from "./HomeCategories";
import { HomeLogoMarquee } from "./HomeLogoMarquee";
import { HomeRail } from "./HomeRail";
import { HomeSearch } from "./HomeSearch";
import { HomeSeeAll } from "./HomeSeeAll";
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
  children,
  t = bosnian,
}: {
  t?: Translate;
  title: string;
  href?: string;
  kind: "featured" | "newest";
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
        <h2 id={id}>{title}</h2>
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
      className={`${styles.container} ${styles.section}`}
      aria-labelledby="nearby-heading"
      data-design="home-nearby"
    >
      <div className={styles.sectionHeading}>
        <h2 id="nearby-heading">{title}</h2>
        {control}
        {mapLabel && (
          <Link href="/mapa" className={styles.subtleLink}>
            {mapLabel}
          </Link>
        )}
      </div>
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
  web,
  phoneMiddle,
  live,
  t = bosnian,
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
  /**
   * The signed-in web home (web/HomeWeb.tsx), drawn from 1000 px instead of everything above;
   * with it, the phone home's sections are drawn on phones only.
   */
  web?: ReactNode;
  /** After Reels: "Pitaj AhiDota" and the globe (the web home has its own). */
  phoneMiddle?: ReactNode;
  /** "AhiBizz uživo", right under the phone's search; the web home places its own. */
  live?: ReactNode;
}) {
  const titles = design.sectionTitles ?? {};
  const featuredTitle = t(titles.featured || msg("Istaknute djelatnosti"));
  const newestTitle = t(titles.newest || msg("Novi na AhiBizzu"));
  const heroTitle = t(design.heroTitle);
  const sections: Record<string, ReactNode> = {
    ...slots,
    // A box of its own, as before, so the phone's section spacing stays as it was.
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
      <div className={styles.container} data-design="home-reels">
        {discovery}
      </div>
    ),
    nearby: slots?.nearby ?? (
      <HomeNearbySection
        title={t(titles.nearby || msg("U blizini"))}
        mapLabel={t("Mapa")}
        control={nearbyControl}
        before={nearbyBefore}
      >
        {nearby}
      </HomeNearbySection>
    ),
    logos: <HomeLogoMarquee title={titles.logos ? t(titles.logos) : undefined} t={t} />,
  };

  // The Play app's order leads whatever the published order says (owner, 2026-12-25): the banner,
  // "Kategorije", "U blizini", Reels, AhiDot with the globe, the best rated and "Za žene"; the
  // other rows follow the published order.
  const shown = (ids: readonly string[]) =>
    ids.map((id) => design.homeOrder.includes(id) && <Fragment key={id}>{sections[id]}</Fragment>);
  const leading = ["sponsored", "categories", "nearby", "reels"];
  const second = ["featured", "women"];
  const blocks = (
    <>
      {shown(leading)}
      {phoneMiddle}
      {shown(second)}
      {shown(design.homeOrder.filter((id) => ![...leading, ...second].includes(id)))}
      {after}
    </>
  );

  return (
    <main id="glavni-sadrzaj" className={styles.home} data-opening>
      <div className={styles.phoneOnly}>
        {/* As drawn: no photo, the large title on the page, the search under it. */}
        <section className={styles.hero} aria-labelledby="home-title" data-design="home-hero">
          <div className={`${styles.container} ${styles.heroContent}`} data-opening-part="greeting">
            <h1 id="home-title" data-design="home-title">
              {heroTitle}
            </h1>
            {design.heroSubtitle && <p className={styles.heroSubtitle}>{t(design.heroSubtitle)}</p>}
          </div>
        </section>
        <HomeSearch key={place} action={searchAction} placeField={placeField} place={place} />
        {live}
      </div>
      {web ? (
        <>
          <div className={styles.phoneOnly}>{blocks}</div>
          <div className={styles.webOnly}>{web}</div>
        </>
      ) : (
        blocks
      )}
    </main>
  );
}
