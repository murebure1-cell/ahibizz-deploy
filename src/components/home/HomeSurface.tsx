import Form from "next/form";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { homePlacePath } from "../../lib/front-page";
import type { HomeCategory } from "../../lib/home";
import { bosnian, msg, type Translate } from "../../lib/i18n/translate";
import {
  defaultVisualDesign,
  type HomeSectionId,
  type VisualDesign,
} from "../../lib/visual-design";
import { Icon, type IconName } from "../Icon";
import { homeQuickCities } from "./cities";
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

/** One tap to a city, as drawn under the search; the chosen one is filled. */
function HomeCityChips({ place, t }: { place: string; t: Translate }) {
  const cities =
    place && !homeQuickCities.includes(place) ? [place, ...homeQuickCities] : homeQuickCities;
  const chip = (label: string, city: string) => (
    <Link
      key={city}
      href={homePlacePath(city)}
      scroll={false}
      className={styles.cityChip}
      aria-current={city === place ? "page" : undefined}
    >
      {label}
    </Link>
  );
  return (
    <nav className={styles.cityChips} aria-label={t("Brzi izbor grada")}>
      {chip(t("Svi gradovi"), "")}
      {cities.map((city) => chip(city, city))}
    </nav>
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
  phoneTop,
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
        mapLabel={t("Karta")}
        control={nearbyControl}
        before={nearbyBefore}
      >
        {nearby}
      </HomeNearbySection>
    ),
    logos: <HomeLogoMarquee title={titles.logos ? t(titles.logos) : undefined} t={t} />,
  };

  // As drawn, the city chips, "Kategorije" and "Reels" lead under the search, wherever the
  // published order puts the two sections; the rest follows that order.
  const leading = ["categories", "reels"];
  const lead = (
    <>
      <HomeCityChips place={place} t={t} />
      {leading.map(
        (id) => design.homeOrder.includes(id) && <Fragment key={id}>{sections[id]}</Fragment>,
      )}
    </>
  );
  // "Istaknute djelatnosti" and "U blizini" kept together in the published order; on a phone
  // the pair is no box at all.
  const order = design.homeOrder.filter((id) => !leading.includes(id));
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
        {/* As drawn: no photo, the large title on the page, the search under it. */}
        <section className={styles.hero} aria-labelledby="home-title" data-design="home-hero">
          <div className={`${styles.container} ${styles.heroContent}`} data-opening-part="greeting">
            <h1 id="home-title" data-design="home-title">
              {heroTitle}
            </h1>
            {design.heroSubtitle && <p className={styles.heroSubtitle}>{t(design.heroSubtitle)}</p>}
          </div>
        </section>
        {/* What to find on the left, where in the accent pill on the right. */}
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
                placeholder={t("Svi gradovi")}
                defaultValue={place}
                maxLength={100}
                autoComplete="address-level2"
              />
            </label>
          </Form>
        </div>
      </div>
      {web ? (
        <>
          <div className={styles.phoneOnly}>
            {phoneTop}
            {lead}
            {blocks}
            {after}
          </div>
          <div className={styles.webOnly}>{web}</div>
        </>
      ) : (
        <>
          {lead}
          {blocks}
          {after}
        </>
      )}
    </main>
  );
}
