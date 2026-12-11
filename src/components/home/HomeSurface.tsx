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
  sub,
  children,
  t = bosnian,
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
              <HomeRowArrow href={href} label={t("Pogledaj sve: {naslov}", { naslov: title })} />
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
        {mapLabel && <HomeRowArrow href="/mapa" label={mapLabel} />}
      </div>
      {control}
      {before}
      <div className={styles.nearbyGrid}>{children}</div>
    </section>
  );
}

/** The end of the phone's Istraži (prototype v5, .kraj-v4): a quiet line and the way to the map. */
function HomeEnd({ t }: { t: Translate }) {
  return (
    <div className={styles.end}>
      <p>{t("To je sve u blizini za sada.")}</p>
      <Link href="/mapa" className="button button-small" prefetch={false}>
        <Icon name="pin" />
        {t("Pogledaj na mapi")}
      </Link>
    </div>
  );
}

/** The round arrow beside a row's heading on the phone (prototype v5, .strelica-dugme). */
export function HomeRowArrow({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={styles.rowArrow} aria-label={label} prefetch={false}>
      <span>
        <Icon name="arrow" />
      </span>
    </Link>
  );
}

/** The live directory and the isolated fixture use one visual surface with separate data adapters. */
export function HomeSurface({
  design = defaultVisualDesign(),
  searchAction,
  // The old field's name and place; the search screen (SearchSheet) carries both now.
  placeField: _placeField,
  place: _place = "",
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
  phoneTop,
  search,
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
  /** On phones only, first under the search: "Pitaj AhiDota" (the web home has its own). */
  phoneTop?: ReactNode;
  /** The pill that opens the search screen (SearchSheet); without it the pill leads to search. */
  search?: ReactNode;
}) {
  const titles = design.sectionTitles ?? {};
  const featuredTitle = t(titles.featured || msg("Istaknute djelatnosti"));
  const newestTitle = t(titles.newest || msg("Novi na AhiBizzu"));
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
      <div className={`${styles.container} ${styles.reelStrip}`} data-design="home-reels">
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

  // "Istaknute djelatnosti" and "U blizini" kept together in the published order; on a phone
  // the pair is no box at all.
  const order = design.homeOrder.filter((id) => id !== "categories");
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
      {/* The phone's Istraži (prototype v5): no banner, a sticky top with the pill that opens the
          search screen and the categories as a row of pills under it. */}
      <div className={styles.phoneOnly}>
        <div className={styles.top} data-design="home-search">
          <h1 className={styles.srOnly}>{t("Istraži")}</h1>
          {search ?? (
            <Link href={searchAction} className={styles.searchPill} prefetch={false}>
              <Icon name="search" />
              <span>{t("Šta tražiš?")}</span>
            </Link>
          )}
          {sections.categories}
        </div>
      </div>
      {web ? (
        <>
          <div className={styles.phoneOnly}>
            {phoneTop}
            {blocks}
            {after}
            <HomeEnd t={t} />
          </div>
          <div className={styles.webOnly}>{web}</div>
        </>
      ) : (
        <>
          {blocks}
          {after}
        </>
      )}
    </main>
  );
}
