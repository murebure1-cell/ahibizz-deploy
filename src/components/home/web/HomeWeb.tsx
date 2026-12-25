import { type ReactNode, Suspense } from "react";
import { homeDayLine } from "../../../lib/display-date";
import { IS_PLAY_EDITION } from "../../../lib/distribution";
import { homeCategories } from "../../../lib/home";
import {
  ahiCards,
  featuredBlock,
  homeWebCategoryTiles,
  homeWebMemberSections,
  invitationLink,
  newestLayout,
} from "../../../lib/home-web";
import type { PublicReel } from "../../../lib/reels";
import type { DirectoryCategory, PublicDirectoryBusiness } from "../../../server/directory";
import type { HomeCounts } from "../../../server/directory/home-counts";
import { publicBusinessView } from "../../../server/directory/public-view";
import type { HomeFreeSlot } from "../../../server/home-free-slot";
import type { HomePerson } from "../../../server/home-web";
import { getLocale, getTranslator } from "../../../server/i18n";
import { siteOrigin } from "../../../server/site-origin";
import { HomeAskDot } from "./HomeAskDot";
import { HomeForYou } from "./HomeForYou";
import { HomeWebAhi } from "./HomeWebAhi";
import { HomeWebCategories } from "./HomeWebCategories";
import { HomeWebFeatured } from "./HomeWebFeatured";
import { HomeWebGreeting } from "./HomeWebGreeting";
import { HomeWebNearby } from "./HomeWebNearby";
import { HomeWebNewest } from "./HomeWebNewest";
import { HomeWebReels } from "./HomeWebReels";
import styles from "./web-home.module.css";

export type HomeWebData = {
  /** The place chosen in this address ("mjesto"), or "". */
  place: string;
  person: Promise<HomePerson | null>;
  categories: Promise<DirectoryCategory[] | null>;
  counts: Promise<HomeCounts | null>;
  featured: Promise<PublicDirectoryBusiness[] | null>;
  freeSlot: Promise<HomeFreeSlot | null>;
  newest: Promise<PublicDirectoryBusiness[] | null>;
  reels: Promise<PublicReel[] | null>;
  /** "U blizini" read for a place: the chosen one, else the person's own city. */
  near: Promise<{ place: string; businesses: PublicDirectoryBusiness[] | null }>;
  /** "AhiBizz uživo", under the greeting. */
  live: ReactNode;
};

/**
 * The signed-in web home (boards RacPocetna and RacPocetnaSvijetla, 2026-12-03). Every read
 * starts at once in DirectoryHome; the page waits for them together, so its blocks arrive as one
 * and none of them pushes another down. Until then the first row keeps its place.
 */
export function HomeWeb(data: HomeWebData) {
  return (
    <Suspense
      fallback={
        <div className={styles.page} data-design="home-web" aria-busy="true">
          <div className={styles.waiting}>
            <span className={styles.waitingCard} />
            <span className={styles.waitingCard} />
          </div>
        </div>
      }
    >
      <HomeWebContent {...data} />
    </Suspense>
  );
}

async function HomeWebContent({
  place,
  person: personRead,
  categories: categoriesRead,
  counts: countsRead,
  featured: featuredRead,
  freeSlot: slotRead,
  newest: newestRead,
  reels: reelsRead,
  near: nearRead,
  live,
}: HomeWebData) {
  const [t, locale, person, categories, counts, featured, slot, newest, reels, near] =
    await Promise.all([
      getTranslator(),
      getLocale(),
      personRead,
      categoriesRead,
      countsRead,
      featuredRead,
      slotRead,
      newestRead,
      reelsRead,
      nearRead,
    ]);
  const now = new Date();
  const classification = categories ?? [];
  const view = (business: PublicDirectoryBusiness) => publicBusinessView(business, classification);
  const city = place || person?.city || "";
  const overview = person?.overview ?? null;
  const shownReels = reels ?? [];
  const { cards, showBusinessInvite, reelPlan, reelBusiness } = homeWebMemberSections(
    person ? person.kind : "guest",
    person && overview
      ? {
          overview,
          upcoming: person.upcoming,
          weekViews: person.weekViews,
          latestUnread: person.latestUnread,
          reels: person.reels,
          playEdition: IS_PLAY_EDITION,
          now,
          locale,
        }
      : null,
    shownReels.length,
  );
  const { tiles } = homeWebCategoryTiles(classification, counts?.byCategory, place);
  const block = featuredBlock(
    featured?.map(view),
    slot ? { business: view(slot.business), time: slot.time, startsAt: slot.startsAt } : null,
  );
  const newestViews = (newest ?? []).map((business) => ({
    business: view(business),
    publishedAt: business.publishedAt ?? null,
  }));
  const origin = siteOrigin();

  return (
    <div className={styles.page} data-design="home-web">
      <section className={styles.top} aria-labelledby="home-web-title">
        <HomeWebGreeting
          t={t}
          day={homeDayLine(now, locale)}
          dayIso={new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sarajevo" }).format(now)}
          city={city}
          searchPlace={city}
          place={place}
          firstName={person?.firstName ?? null}
        />
        <HomeAskDot accountId={person?.id ?? null} />
      </section>

      {live}
      {cards.length > 0 && <HomeForYou cards={cards} t={t} />}

      {tiles.length > 0 && (
        <HomeWebCategories
          tiles={tiles}
          others={homeCategories(classification).filter(
            ({ id }) => !tiles.some((tile) => tile.id === id),
          )}
          place={place}
          t={t}
        />
      )}

      <div className={styles.pair} data-alone={block.layout ? undefined : ""}>
        {block.layout && <HomeWebFeatured block={block} t={t} />}
        <HomeWebNearby
          place={near.place}
          placeBusinesses={near.businesses?.slice(0, 6).map(view) ?? null}
          categories={classification.map(({ id, name, parentId }) => ({ id, name, parentId }))}
          explicit={Boolean(place)}
        />
      </div>

      {reelPlan.visible && (
        <HomeWebReels
          reels={shownReels.slice(0, reelPlan.shown)}
          plan={reelPlan}
          business={reelBusiness}
          reelRule={person?.reels ?? null}
          now={now}
          t={t}
          locale={locale}
        />
      )}

      <HomeWebNewest
        layout={newestLayout(newestViews.length)}
        showBusinessInvite={showBusinessInvite}
        businesses={newestViews}
        now={now}
        shareLink={origin ? invitationLink(origin) : null}
        t={t}
      />

      <HomeWebAhi cards={ahiCards(IS_PLAY_EDITION)} t={t} />
    </div>
  );
}
