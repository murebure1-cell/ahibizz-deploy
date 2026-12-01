import { Suspense } from "react";
import { homeCategories, homeCategoryTiles, homePlace } from "../../lib/home";
import { msg, type Translate } from "../../lib/i18n/translate";
import { getDatabase } from "../../server/db";
import {
  type DirectoryCategory,
  getPublicDirectoryService,
  type PublicDirectoryBusiness,
} from "../../server/directory";
import { type HomeCounts, homeCounts } from "../../server/directory/home-counts";
import { type HomeRowKey, homeRowKeys, homeRows } from "../../server/directory/home-rows";
import { publicBusinessView } from "../../server/directory/public-view";
import { type HomeFreeSlot, homeFreeSlot } from "../../server/home-free-slot";
import { getTranslator } from "../../server/i18n";
import { currentReelViewer } from "../../server/reels/viewer";
import { readPublishedDesign } from "../../server/visual-design-store";
import { LogoColdOpen } from "../brand/LogoColdOpen";
import { LogoIntro } from "../brand/LogoIntro";
import { DirectoryResultCard } from "../directory/DirectoryResultCard";
import { HomeMapBanner } from "../map/HomeMapBanner";
import { RecentReels } from "../reels/ReelShelf";
import { HomeCategories } from "./HomeCategories";
import { HomeCategoryRow } from "./HomeCategoryRow";
import { HomeCategoryTiles } from "./HomeCategoryTiles";
import { HomeFeaturedMosaic, HomeFeaturedPhoto } from "./HomeFeaturedMosaic";
import { HomeFeaturedRail } from "./HomeFeaturedRail";
import { HomeJoinBand } from "./HomeJoinBand";
import { HomeNearbyControl, HomeNearbyProvider, HomeNearbyResults } from "./HomeNearby";
import { HomeSlotCard } from "./HomeSlotCard";
import { HomeSponsoredSlot } from "./HomeSponsoredSlot";
import {
  HomeBusinessRail,
  HomeListingsSection,
  HomeNearbySection,
  HomeSurface,
} from "./HomeSurface";
import { HomeHeroCount } from "./HomeWebHero";
import homeStyles from "./home.module.css";
import webStyles from "./home-web.module.css";

type Categories = Promise<DirectoryCategory[] | null>;
type Listings = Promise<PublicDirectoryBusiness[] | null>;
type Rows = ReturnType<typeof homeRows>;
type Promoted = Promise<{
  items: PublicDirectoryBusiness[];
  pageSize: number;
  hasMore: boolean;
} | null>;
type Counts = Promise<HomeCounts | null>;

async function HomeWebCount({ data, place, t }: { data: Counts; place: string; t: Translate }) {
  return <HomeHeroCount total={(await data)?.total} place={place} t={t} />;
}

async function HomeWebTiles({
  data,
  classification,
  place,
  t,
}: {
  data: Counts;
  classification: Categories;
  place: string;
  t: Translate;
}) {
  const [counts, categories] = await Promise.all([data, classification]);
  return (
    <HomeCategoryTiles
      tiles={homeCategoryTiles(categories ?? [], counts?.byCategory, place)}
      allHref={place ? `/pretraga?${new URLSearchParams({ mjesto: place })}` : "/pretraga"}
      t={t}
    />
  );
}

/** Beside the wide hero: a free slot today, else the first featured business, else nothing. */
async function HomeWebAside({
  slot,
  featured,
  classification,
  t,
}: {
  slot: Promise<HomeFreeSlot | null>;
  featured: Promoted;
  classification: Categories;
  t: Translate;
}) {
  const [found, promoted, categories] = await Promise.all([slot, featured, classification]);
  if (found)
    return (
      <HomeSlotCard
        business={publicBusinessView(found.business, categories ?? [])}
        startsAt={found.startsAt}
        time={found.time}
        t={t}
      />
    );
  // The mosaic below shows the first three featured businesses; the aside takes a fourth so no
  // business appears twice, and without one the hero spans the whole row.
  const first = promoted?.items[3];
  if (!first) return null;
  return (
    <HomeFeaturedPhoto
      business={publicBusinessView(first, categories ?? [])}
      size="large"
      chip={t("Istaknuto")}
      t={t}
      className={webStyles.asideCard}
    />
  );
}

/** The default titles of the home rows; the published design may rename each one. */
const rowTitles: Record<HomeRowKey, string> = {
  restaurants: msg("Restorani"),
  autoServices: msg("Autoservisi"),
  health: msg("Zdravlje i ljepota"),
  women: msg("Za žene"),
  butchers: msg("Mesnice"),
  forHome: msg("Sve za dom"),
};

async function HomeDirectoryCategories({
  data,
  place,
  title,
  t,
}: {
  data: Categories;
  place: string;
  title?: string;
  t: Translate;
}) {
  return (
    <HomeCategories
      t={t}
      title={title}
      categories={homeCategories((await data) ?? [], place)}
      allHref={place ? `/pretraga?${new URLSearchParams({ mjesto: place })}` : "/pretraga"}
    />
  );
}

async function HomeRow({
  id,
  data,
  classification,
  title,
  t,
}: {
  id: HomeRowKey;
  data: Rows;
  classification: Categories;
  title: string;
  t: Translate;
}) {
  const [rows, categories] = await Promise.all([data, classification]);
  const spec = rows?.specs.find((item) => item.key === id);
  const businesses = rows?.rows.get(id);
  if (!spec || !businesses?.length) return null;
  return (
    <HomeCategoryRow
      id={id}
      title={title}
      href={spec.href}
      businesses={businesses.map((business) => publicBusinessView(business, categories ?? []))}
      t={t}
    />
  );
}

async function HomeNewestListings({
  data,
  example,
  classification,
  title,
  t,
}: {
  data: Listings;
  example: Promise<PublicDirectoryBusiness | null>;
  classification: Categories;
  title: string;
  t: Translate;
}) {
  const [businesses, categories, sample] = await Promise.all([data, classification, example]);
  const cards = (businesses ?? []).map((business) => (
    <DirectoryResultCard
      key={business.id}
      business={publicBusinessView(business, categories ?? [])}
      compact
    />
  ));
  if (sample && !businesses?.some((business) => business.id === sample.id))
    cards.push(
      <DirectoryResultCard
        key={sample.id}
        business={publicBusinessView(sample, categories ?? [])}
        compact
        example
      />,
    );
  if (!cards.length) return null;
  return (
    <HomeListingsSection kind="newest" title={title} t={t}>
      <HomeBusinessRail label={title} cards={cards} />
    </HomeListingsSection>
  );
}

async function HomePromotedListings({
  data,
  classification,
  title,
  t,
}: {
  data: Promoted;
  classification: Categories;
  title: string;
  t: Translate;
}) {
  const [businesses, categories] = await Promise.all([data, classification]);
  if (!businesses?.items.length) return null;
  const views = businesses.items.map((business) => publicBusinessView(business, categories ?? []));
  return (
    <HomeListingsSection
      kind="featured"
      title={title}
      t={t}
      href={businesses?.items.length ? "/pretraga?istaknute=sve" : undefined}
    >
      <div className={homeStyles.phoneOnly}>
        <HomeFeaturedRail
          title={title}
          initial={views}
          initiallyMore={businesses.hasMore}
          pageSize={businesses.pageSize}
          categories={categories ?? []}
          example={null}
        />
      </div>
      <div className={homeStyles.webOnly}>
        <HomeFeaturedMosaic businesses={views} t={t} />
      </div>
    </HomeListingsSection>
  );
}

async function HomeLocalDirectory({
  data,
  classification,
  place,
  title,
  mapLabel,
}: {
  data: Listings;
  classification: Categories;
  place: string;
  title: string;
  mapLabel: string;
}) {
  const [businesses, categories] = await Promise.all([data, classification]);
  return (
    <>
      <HomeNearbyProvider
        key={place}
        categories={categories ?? []}
        initialBusinesses={(businesses ?? []).map((business) =>
          publicBusinessView(business, categories ?? []),
        )}
        available={place ? businesses !== null : categories !== null}
        place={place}
      >
        <HomeNearbySection title={title} mapLabel={mapLabel} control={<HomeNearbyControl />}>
          <HomeNearbyResults exampleId={homeExampleId} />
        </HomeNearbySection>
      </HomeNearbyProvider>
      {/* The globe banner is not part of the wide web home. */}
      <div className={homeStyles.phoneOnly}>
        <HomeMapBanner />
      </div>
    </>
  );
}

const homeExampleId = "d0914355-b85e-40cd-b570-95eea243dc26";

/**
 * The directory home: search, categories, featured and newest businesses and what is nearby.
 * It is drawn at "/" for a signed-in visitor, an installed app and the Play edition, and at
 * "/pocetna" for everyone (see lib/front-page.ts). `mjesto` is the page's own search parameter.
 */
export async function DirectoryHome({ mjesto }: { mjesto?: string | string[] }) {
  const [design, t] = await Promise.all([readPublishedDesign(), getTranslator()]);
  const place = homePlace(mjesto);
  const service = getPublicDirectoryService();
  const classification =
    service?.categories().then(
      (value) => value.categories,
      () => null,
    ) ?? Promise.resolve(null);
  const local =
    place && service
      ? service.listPublic({ city: place }).then(
          (value) => value.items,
          () => null,
        )
      : Promise.resolve(null);
  const featured = service?.homeAllPromotions().catch(() => null) ?? Promise.resolve(null);
  // "Novi na AhiBizzu" left the drawn order; it is read only while a published order keeps it.
  const newest =
    (design.homeOrder.includes("newest") && service?.homeNewest().catch(() => null)) ||
    Promise.resolve(null);
  const rows: Rows = classification.then(async (categories) =>
    categories ? homeRows(categories, { place, blockViewer: await currentReelViewer() }) : null,
  );
  const example = service?.readPublic(homeExampleId).catch(() => null) ?? Promise.resolve(null);
  // The wide web home: real counts for the hero and the tiles, and a free slot today.
  const counts: Counts = currentReelViewer().then(
    (viewer) => homeCounts(getDatabase(), { place, blockViewer: viewer }),
    () => null,
  );
  const freeSlot = Promise.all([featured, currentReelViewer()]).then(([promoted, viewer]) =>
    homeFreeSlot({
      preferIds: promoted?.items.map(({ id }) => id) ?? [],
      place,
      blockViewer: viewer,
    }),
  );
  const titles = design.sectionTitles ?? {};
  const nearbyTitle = t(titles.nearby || msg("U blizini"));
  return (
    <>
      <LogoIntro />
      <LogoColdOpen />
      <HomeSurface
        t={t}
        design={design}
        searchAction="/pretraga"
        placeField="mjesto"
        place={place}
        heroCount={
          <Suspense fallback={null}>
            <HomeWebCount data={counts} place={place} t={t} />
          </Suspense>
        }
        heroAside={
          <Suspense fallback={null}>
            <HomeWebAside
              slot={freeSlot}
              featured={featured}
              classification={classification}
              t={t}
            />
          </Suspense>
        }
        categoryTiles={
          <Suspense fallback={null}>
            <HomeWebTiles data={counts} classification={classification} place={place} t={t} />
          </Suspense>
        }
        after={
          // A div, so the last row stays `.section:last-of-type` and keeps its bottom padding.
          <div>
            <HomeJoinBand t={t} />
          </div>
        }
        discovery={
          <Suspense fallback={null}>
            <RecentReels />
          </Suspense>
        }
        slots={{
          ...Object.fromEntries(
            homeRowKeys.map((id) => [
              id,
              <Suspense key={id} fallback={null}>
                <HomeRow
                  id={id}
                  data={rows}
                  classification={classification}
                  title={t(titles[id] || rowTitles[id])}
                  t={t}
                />
              </Suspense>,
            ]),
          ),
          sponsored: (
            <Suspense fallback={null}>
              <HomeSponsoredSlot />
            </Suspense>
          ),
          categories: (
            <Suspense fallback={null}>
              <HomeDirectoryCategories
                data={classification}
                place={place}
                title={titles.categories ? t(titles.categories) : undefined}
                t={t}
              />
            </Suspense>
          ),
          featured: (
            <Suspense fallback={null}>
              <HomePromotedListings
                data={featured}
                classification={classification}
                title={t(titles.featured || msg("Istaknute djelatnosti"))}
                t={t}
              />
            </Suspense>
          ),
          newest: (
            <Suspense fallback={null}>
              <HomeNewestListings
                data={newest}
                example={example}
                classification={classification}
                title={t(titles.newest || msg("Novi na AhiBizzu"))}
                t={t}
              />
            </Suspense>
          ),
          nearby: (
            <Suspense fallback={<HomeNearbySection title={nearbyTitle} mapLabel={t("Karta")} />}>
              <HomeLocalDirectory
                data={local}
                classification={classification}
                place={place}
                title={nearbyTitle}
                mapLabel={t("Karta")}
              />
            </Suspense>
          ),
        }}
      />
    </>
  );
}
