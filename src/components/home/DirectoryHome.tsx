import { Suspense } from "react";
import { homeCategories, homePlace } from "../../lib/home";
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
import { readHomeFeatured } from "../../server/home-featured";
import { homeFreeSlot } from "../../server/home-free-slot";
import { readHomePerson } from "../../server/home-web";
import { getTranslator } from "../../server/i18n";
import { listPublicReels } from "../../server/reels/service";
import { currentReelViewer } from "../../server/reels/viewer";
import { readPublishedDesign } from "../../server/visual-design-store";
import { AppNewsSlot } from "../app-news/AppNewsSlot";
import { LogoColdOpen } from "../brand/LogoColdOpen";
import { LogoIntro } from "../brand/LogoIntro";
import { DirectoryResultCard } from "../directory/DirectoryResultCard";
import { Icon } from "../Icon";
import { RecentReels } from "../reels/ReelShelf";
import { DirectorySearchSheet } from "./DirectorySearchSheet";
import { HomeCategories } from "./HomeCategories";
import { HomeCategoryRow } from "./HomeCategoryRow";
import { HomeNearbyControl, HomeNearbyProvider, HomeNearbyResults } from "./HomeNearby";
import { HomeCardsSkeleton, HomePillsSkeleton } from "./HomeSkeleton";
import { HomeSponsoredSlot } from "./HomeSponsoredSlot";
import {
  HomeBusinessRail,
  HomeListingsSection,
  HomeNearbySection,
  HomeSurface,
} from "./HomeSurface";
import homeStyles from "./home.module.css";
import { HomeWeb } from "./web/HomeWeb";

type Categories = Promise<DirectoryCategory[] | null>;
type Listings = Promise<PublicDirectoryBusiness[] | null>;
type Rows = ReturnType<typeof homeRows>;
/** The businesses the administration chose for "Istaknuto" (at most three, migration 0075). */
type Featured = Promise<PublicDirectoryBusiness[] | null>;
type Counts = Promise<HomeCounts | null>;

/** The default titles of the home rows; the published design may rename each one. */
const rowTitles: Record<HomeRowKey, string> = {
  restaurants: msg("Restorani"),
  autoServices: msg("Autoservisi"),
  health: msg("Ljepota i njega"),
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
      allHref={place ? `/kategorije?${new URLSearchParams({ mjesto: place })}` : "/kategorije"}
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

/** The main categories' own rows (server/directory/home-rows.ts), under the last fixed row. */
async function HomeMoreRows({
  data,
  classification,
  t,
}: {
  data: Rows;
  classification: Categories;
  t: Translate;
}) {
  const [rows, categories] = await Promise.all([data, classification]);
  return (rows?.specs ?? [])
    .filter((spec) => spec.title)
    .map((spec) => (
      <HomeCategoryRow
        key={spec.key}
        id={spec.key}
        title={t(spec.title ?? "")}
        href={spec.href}
        businesses={(rows?.rows.get(spec.key) ?? []).map((business) =>
          publicBusinessView(business, categories ?? []),
        )}
        t={t}
      />
    ));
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
  // No "Istaknuto" from a paid promotion on the home; only the administration's list carries it.
  const cards = (businesses ?? []).map((business) => (
    <DirectoryResultCard
      key={business.id}
      business={{ ...publicBusinessView(business, categories ?? []), featured: false }}
      compact
    />
  ));
  if (sample && !businesses?.some((business) => business.id === sample.id))
    cards.push(
      <DirectoryResultCard
        key={sample.id}
        business={{ ...publicBusinessView(sample, categories ?? []), featured: false }}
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

/**
 * "Istaknute djelatnosti": only the businesses the administration chose (owner 2026-12-01),
 * never a paid promotion or a package; with none chosen the block is left out. Being chosen
 * is no verification and grants no mark.
 */
async function HomeFeaturedListings({
  data,
  classification,
  title,
  t,
}: {
  data: Featured;
  classification: Categories;
  title: string;
  t: Translate;
}) {
  const [businesses, categories] = await Promise.all([data, classification]);
  if (!businesses?.length) return null;
  const views = businesses.map((business) => publicBusinessView(business, categories ?? []));
  return (
    // The phone's markup as before: the quiet line is drawn from 1000px only, where the web home
    // (web/HomeWeb.tsx) stands in place of this section.
    <HomeListingsSection
      kind="featured"
      title={title}
      sub={t("Izdvojila administracija AhiBizza")}
      t={t}
    >
      <div className={homeStyles.phoneOnly}>
        <HomeBusinessRail
          label={title}
          cards={views.map((business) => (
            <DirectoryResultCard key={business.id} business={business} compact />
          ))}
        />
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
  );
}

const homeExampleId = "d0914355-b85e-40cd-b570-95eea243dc26";

/** The pill on Istraži before its search screen has its choices (the categories and places). */
function HomeSearchPill({ t }: { t: Translate }) {
  return (
    <a href="/pretraga" className={homeStyles.searchPill}>
      <Icon name="search" />
      <span>{t("Šta tražiš?")}</span>
    </a>
  );
}

/**
 * The pill that opens the search screen (SearchSheet): the main categories with their counts
 * and the places the published businesses name, so a choice never promises what search lacks.
 */
function HomeSearch({
  data,
  counts,
  place,
  t,
}: {
  data: Categories;
  counts: Counts;
  place: string;
  t: Translate;
}) {
  return (
    <DirectorySearchSheet
      categories={data}
      counts={counts}
      triggerClassName={homeStyles.searchPill}
      initial={{ place }}
    >
      <Icon name="search" />
      <span>{t("Šta tražiš?")}</span>
    </DirectorySearchSheet>
  );
}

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
  // "Istaknuto" is the administration's own choice; paid promotions do not feed the home.
  const featured: Featured = currentReelViewer().then((viewer) => readHomeFeatured(viewer));
  // "Novi na AhiBizzu" left the drawn order; it is read only while a published order keeps it.
  const newest =
    (design.homeOrder.includes("newest") && service?.homeNewest().catch(() => null)) ||
    Promise.resolve(null);
  const rows: Rows = classification.then(async (categories) =>
    categories ? homeRows(categories, { place, blockViewer: await currentReelViewer() }) : null,
  );
  const example = service?.readPublic(homeExampleId).catch(() => null) ?? Promise.resolve(null);

  // The signed-in web home (web/HomeWeb.tsx): every read starts here, side by side.
  const viewer = currentReelViewer();
  const counts: Counts = viewer.then(
    (blockViewer) => homeCounts(getDatabase(), { place, blockViewer }),
    () => null,
  );
  const freeSlot = Promise.all([featured, viewer]).then(([chosen, blockViewer]) =>
    homeFreeSlot({ laterIds: chosen?.map(({ id }) => id) ?? [], place, blockViewer }),
  );
  const person = readHomePerson().catch(() => null);
  // "U blizini" reads the chosen place, else the city of the person's profile.
  const near = Promise.all([person, viewer]).then(async ([who, blockViewer]) => {
    const city = place || who?.city || "";
    if (!city || !service) return { place: city, businesses: null };
    const businesses = await service
      .listPublic({ city }, false, blockViewer)
      .then((value) => value.items)
      .catch(() => null);
    return { place: city, businesses };
  });
  const webNewest = viewer.then((blockViewer) =>
    service ? service.homeNewest(blockViewer).catch(() => null) : null,
  );
  const reels = viewer.then((blockViewer) =>
    listPublicReels(null, 6, 0, blockViewer).catch(() => null),
  );
  const titles = design.sectionTitles ?? {};
  const lastRow = design.homeOrder.findLast((id) =>
    (homeRowKeys as readonly string[]).includes(id),
  );
  const nearbyTitle = t(titles.nearby || msg("U blizini"));
  // While the home loads, the pills and the first two rows of cards keep their places as a
  // skeleton, so the sections do not arrive on an empty screen.
  const cardRows: readonly string[] = ["featured", "newest", ...homeRowKeys];
  const waiting = design.homeOrder.filter((id) => cardRows.includes(id)).slice(0, 2);
  const waitingRow = (id: string) => (waiting.includes(id) ? <HomeCardsSkeleton /> : null);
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
        search={
          <Suspense fallback={<HomeSearchPill t={t} />}>
            <HomeSearch data={classification} counts={counts} place={place} t={t} />
          </Suspense>
        }
        web={
          <HomeWeb
            place={place}
            person={person}
            categories={classification}
            counts={counts}
            featured={featured}
            freeSlot={freeSlot}
            newest={webNewest}
            reels={reels}
            near={near}
          />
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
              <Suspense key={id} fallback={waitingRow(id)}>
                <HomeRow
                  id={id}
                  data={rows}
                  classification={classification}
                  title={t(titles[id] || rowTitles[id])}
                  t={t}
                />
                {id === lastRow && (
                  <HomeMoreRows data={rows} classification={classification} t={t} />
                )}
              </Suspense>,
            ]),
          ),
          sponsored: (
            <Suspense fallback={null}>
              <HomeSponsoredSlot city={near.then((found) => found.place)} />
            </Suspense>
          ),
          categories: (
            <Suspense fallback={<HomePillsSkeleton />}>
              <HomeDirectoryCategories
                data={classification}
                place={place}
                title={titles.categories ? t(titles.categories) : undefined}
                t={t}
              />
            </Suspense>
          ),
          featured: (
            <Suspense fallback={waitingRow("featured")}>
              <HomeFeaturedListings
                data={featured}
                classification={classification}
                title={t(titles.featured || msg("Istaknute djelatnosti"))}
                t={t}
              />
            </Suspense>
          ),
          newest: (
            <Suspense fallback={waitingRow("newest")}>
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
      {/* "Novosti u aplikaciji": for a signed-in person, the newest announcement not yet seen. */}
      <Suspense fallback={null}>
        <AppNewsSlot />
      </Suspense>
    </>
  );
}
