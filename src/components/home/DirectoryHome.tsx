import { Suspense } from "react";
import { homeCategories, homePlace } from "../../lib/home";
import { bestRated } from "../../lib/home-cards";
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
import { readLiveTotals } from "../../server/live-totals";
import { listPublicReels } from "../../server/reels/service";
import { currentReelViewer } from "../../server/reels/viewer";
import { shareReads } from "../../server/shared-read";
import { readPublishedDesign } from "../../server/visual-design-store";
import { DirectoryResultCard } from "../directory/DirectoryResultCard";
import { LiveHome } from "../live/LiveHome";
import { HomeBusinessSlide } from "./HomeBusinessSlide";
import { HomeCategories } from "./HomeCategories";
import { HomeCategoryRow } from "./HomeCategoryRow";
import { HomeGlobe } from "./HomeGlobe";
import { HomeNearbyControl, HomeNearbyProvider, HomeNearbyResults } from "./HomeNearby";
import { HomeReelCircles } from "./HomeReelCircles";
import { HomeSlides } from "./HomeSlides";
import { HomeSponsoredSlot } from "./HomeSponsoredSlot";
import {
  HomeBusinessRail,
  HomeListingsSection,
  HomeNearbySection,
  HomeSurface,
} from "./HomeSurface";
import slides from "./home-slides.module.css";
import { HomePhoneDot, HomePhoneDotPending } from "./web/HomePhoneDot";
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

/** The main categories that have a business here; all of them while the counts are unknown. */
async function HomeDirectoryCategories({
  data,
  counts,
  place,
  title,
  t,
}: {
  data: Categories;
  counts: Counts;
  place: string;
  title?: string;
  t: Translate;
}) {
  const [categories, counted] = await Promise.all([data, counts]);
  return (
    <HomeCategories
      t={t}
      title={title}
      categories={homeCategories(categories ?? [], place).filter(
        ({ id }) => !counted?.total || counted.byCategory.has(id),
      )}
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

/** Up to three of the best rated with a photograph, as in the Play app; never the chosen ones. */
async function HomeBestRated({
  data,
  chosen,
  classification,
  t,
}: {
  data: Listings;
  chosen: Featured;
  classification: Categories;
  t: Translate;
}) {
  const [businesses, taken, categories] = await Promise.all([data, chosen, classification]);
  const best = bestRated(
    (businesses ?? [])
      .filter((business) => !taken?.some(({ id }) => id === business.id))
      .map((business) => publicBusinessView(business, categories ?? [])),
  );
  if (!best.length) return null;
  return (
    <section
      className={`${slides.banner} ${slides.best}`}
      aria-label={t("Najbolje ocijenjeno")}
      data-design="home-featured"
    >
      <HomeSlides>
        {best.map((business) => (
          <HomeBusinessSlide
            key={business.id}
            business={business}
            tag={t("Najbolje ocijenjeno")}
            icon="star"
            t={t}
          />
        ))}
      </HomeSlides>
    </section>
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
      available={businesses !== null}
      place={place}
    >
      <HomeNearbySection title={title} mapLabel={mapLabel} control={<HomeNearbyControl />}>
        <HomeNearbyResults exampleId={homeExampleId} />
      </HomeNearbySection>
    </HomeNearbyProvider>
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
  // "Istaknuto" is the administration's own choice; paid promotions do not feed the home.
  const featured: Featured = currentReelViewer().then((viewer) => readHomeFeatured(viewer));
  const rows: Rows = classification.then(async (categories) =>
    categories ? homeRows(categories, { place, blockViewer: await currentReelViewer() }) : null,
  );
  const example = service?.readPublic(homeExampleId).catch(() => null) ?? Promise.resolve(null);

  // The signed-in web home (web/HomeWeb.tsx): every read starts here, side by side.
  const viewer = currentReelViewer();
  const counts: Counts = viewer.then(
    (blockViewer) => homeCounts({ place, blockViewer }),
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
  // The phone's "U blizini" reads the chosen place, else everything, until the location is known.
  const local: Listings = place
    ? near.then(({ businesses }) => businesses)
    : viewer.then(
        (blockViewer) =>
          service
            ?.listPublic({}, false, blockViewer)
            .then((value) => value.items)
            .catch(() => null) ?? null,
        () => null,
      );
  const newest: Listings = viewer.then((blockViewer) =>
    service ? service.homeNewest(blockViewer).catch(() => null) : null,
  );
  const reels = viewer.then((blockViewer) =>
    listPublicReels(null, 6, 0, blockViewer, shareReads(getDatabase())).catch(() => null),
  );
  const live = readLiveTotals();
  const titles = design.sectionTitles ?? {};
  const lastRow = design.homeOrder.findLast((id) =>
    (homeRowKeys as readonly string[]).includes(id),
  );
  const nearbyTitle = [t(titles.nearby || msg("U blizini")), place].filter(Boolean).join(" · ");
  return (
    <>
      <HomeSurface
        t={t}
        design={design}
        searchAction="/pretraga"
        placeField="mjesto"
        place={place}
        live={<LiveHome totals={live} />}
        phoneMiddle={
          <>
            <Suspense fallback={<HomePhoneDotPending />}>
              <PhoneDot person={person} />
            </Suspense>
            <HomeGlobe t={t} />
          </>
        }
        web={
          <HomeWeb
            place={place}
            person={person}
            categories={classification}
            counts={counts}
            featured={featured}
            freeSlot={freeSlot}
            newest={newest}
            reels={reels}
            near={near}
            live={<LiveHome totals={live} />}
          />
        }
        discovery={
          <Suspense fallback={null}>
            <HomeReelCircles />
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
                {id === lastRow && (
                  <HomeMoreRows data={rows} classification={classification} t={t} />
                )}
              </Suspense>,
            ]),
          ),
          sponsored: (
            <Suspense fallback={null}>
              <HomeSponsoredSlot
                city={near.then((found) => found.place)}
                featured={Promise.all([featured, classification]).then(
                  ([chosen, categories]) =>
                    chosen?.map((business) => publicBusinessView(business, categories ?? [])) ?? [],
                )}
              />
            </Suspense>
          ),
          categories: (
            <Suspense fallback={null}>
              <HomeDirectoryCategories
                data={classification}
                counts={counts}
                place={place}
                title={titles.categories ? t(titles.categories) : undefined}
                t={t}
              />
            </Suspense>
          ),
          featured: (
            <Suspense fallback={null}>
              <HomeBestRated data={local} chosen={featured} classification={classification} t={t} />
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
            <Suspense fallback={<HomeNearbySection title={nearbyTitle} mapLabel={t("Mapa")} />}>
              <HomeLocalDirectory
                data={local}
                classification={classification}
                place={place}
                title={nearbyTitle}
                mapLabel={t("Mapa")}
              />
            </Suspense>
          ),
        }}
      />
    </>
  );
}

/** "Pitaj AhiDota" on the phone home; it asks the server only for a signed-in person. */
async function PhoneDot({ person }: { person: Promise<{ id: string } | null> }) {
  const who = await person;
  return <HomePhoneDot accountId={who?.id ?? null} />;
}
