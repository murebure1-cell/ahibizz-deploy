"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { homePath, homePlacePath } from "../../lib/front-page";
import { fetchNearbyPages, nearbyDirectoryPath } from "../../lib/home-nearby";
import type { PublicBusinessView } from "../../lib/public-business";
import { pullRefreshEvent } from "../../lib/pull-to-refresh";
import { DirectoryResultCard } from "../directory/DirectoryResultCard";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { useDeviceLocation } from "../location/DeviceLocation";
import { HomeNearbyPanel } from "./HomeNearbyPanel";
import { HomeBusinessRail, HomeEmptyState } from "./HomeSurface";
import homeStyles from "./home.module.css";
import styles from "./nearby.module.css";

type NearbyProps = {
  categories: { id: string; name: string; parentId: string | null }[];
  initialBusinesses: PublicBusinessView[];
  available: boolean;
  place: string;
  children: ReactNode;
};
type NearbyContext = {
  businesses: PublicBusinessView[];
  state: "waiting" | "loading" | "ready" | "unavailable";
  place: string;
  useGps: boolean;
  refresh: "pending" | "failed" | null;
  pagination: "pending" | "failed" | null;
  hasMore: boolean;
  loadMore: () => void;
  retryRefresh: () => void;
  location: ReturnType<typeof useDeviceLocation>;
  chooseGps: () => void;
  chooseCity: () => void;
};
const Context = createContext<NearbyContext | null>(null);

type NearbySnapshot = Awaited<ReturnType<typeof fetchNearbyPages>> & { path: string };
type NearbyRequest = { path: string; page: number };
type NearbyFailure = { path: string; kind: "refresh" | "page" };

export function HomeNearbyProvider({
  categories,
  initialBusinesses,
  available,
  place,
  children,
}: NearbyProps) {
  const [useGps, setUseGps] = useState(!place);
  const router = useRouter();
  const location = useDeviceLocation({ active: useGps });
  const path = useGps && location.point ? nearbyDirectoryPath(location.point) : null;
  const latest = useRef<NearbySnapshot | null>(null);
  const [snapshot, setSnapshot] = useState<NearbySnapshot | null>(null);
  const [request, setRequest] = useState<NearbyRequest | null>(null);
  const [failure, setFailure] = useState<NearbyFailure | null>(null);
  useEffect(() => {
    if (!path) {
      latest.current = null;
      setSnapshot(null);
      setRequest(null);
      setFailure(null);
      return;
    }
    const previous = latest.current;
    const sameLocation = previous?.path === path;
    const firstPage = sameLocation ? previous.page + 1 : 1;
    // Replace a widened list as one snapshot, so a coordinate change cannot mix two locations.
    const lastPage = sameLocation
      ? request?.path === path
        ? request.page
        : previous.page
      : (previous?.page ?? 1);
    if (lastPage < firstPage) return;
    let current = true;
    const abort = new AbortController();
    const timeout = window.setTimeout(() => abort.abort(), 12_000);
    setFailure(null);
    void (async () => {
      try {
        const response = await fetchNearbyPages(
          path,
          categories,
          firstPage,
          lastPage,
          abort.signal,
        );
        if (!current) return;
        const items = new Map(
          [...(sameLocation ? previous.items : []), ...response.items].map((item) => [
            item.id,
            item,
          ]),
        );
        const next = { ...response, path, items: [...items.values()] };
        latest.current = next;
        setSnapshot(next);
      } catch {
        if (current) setFailure({ path, kind: sameLocation ? "page" : "refresh" });
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => {
      current = false;
      window.clearTimeout(timeout);
      abort.abort();
    };
  }, [path, categories, request]);
  // Pulling the screen down reads the nearby list again from its first page.
  useEffect(() => {
    if (!path) return;
    const again = () => {
      latest.current = null;
      setRequest({ path, page: 1 });
    };
    window.addEventListener(pullRefreshEvent, again);
    return () => window.removeEventListener(pullRefreshEvent, again);
  }, [path]);
  const value = useMemo<NearbyContext>(() => {
    const gpsResults = path ? snapshot : null;
    const refreshFailed = failure?.path === path && failure.kind === "refresh";
    const paginationPending =
      path && gpsResults?.path === path && request?.path === path && request.page > gpsResults.page;
    return {
      businesses: useGps ? (gpsResults?.items ?? []) : initialBusinesses,
      state: useGps
        ? !path
          ? "waiting"
          : gpsResults
            ? "ready"
            : refreshFailed
              ? "unavailable"
              : "loading"
        : available
          ? "ready"
          : "unavailable",
      place,
      useGps,
      location,
      refresh:
        gpsResults && gpsResults.path !== path ? (refreshFailed ? "failed" : "pending") : null,
      pagination: paginationPending
        ? failure?.path === path && failure.kind === "page"
          ? "failed"
          : "pending"
        : null,
      hasMore: gpsResults?.hasMore ?? false,
      loadMore() {
        if (!gpsResults || !path || gpsResults.path !== path || !gpsResults.hasMore) return;
        setRequest({ path, page: gpsResults.page + 1 });
      },
      retryRefresh() {
        if (path) setRequest({ path, page: 1 });
      },
      chooseGps() {
        setUseGps(true);
        if (place) router.replace(homePlacePath(), { scroll: false });
        location.requestLocation();
      },
      chooseCity() {
        setUseGps(false);
      },
    };
  }, [
    useGps,
    snapshot,
    request,
    failure,
    path,
    initialBusinesses,
    available,
    place,
    location,
    router,
  ]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useNearby() {
  const context = useContext(Context);
  if (!context) throw new Error("Nearby provider is missing");
  return context;
}

export function HomeNearbyControl() {
  const t = useT();
  const { location, chooseGps, chooseCity, place, useGps, refresh } = useNearby();
  // With a working device location the list speaks for itself; only a refresh needs a status line.
  if (useGps && location.point)
    return refresh ? (
      <div className={styles.controls}>
        <span className={styles.current} role="status">
          <Icon name="pin" />
          {refresh === "pending"
            ? t("Osvježavamo rezultate…")
            : t("Rezultati za prethodnu lokaciju")}
        </span>
      </div>
    ) : null;
  return (
    <div className={styles.controls}>
      {location.permission === "denied" ? null : (
        <button
          type="button"
          className={styles.locate}
          disabled={location.status === "locating"}
          onClick={chooseGps}
        >
          <Icon name="pin" />
          {location.status === "locating" ? t("Pronalazimo lokaciju…") : t("Koristi moju lokaciju")}
        </button>
      )}
      <details className={styles.city}>
        <summary>{!useGps && place ? place : t("Odaberi grad")}</summary>
        <Form
          action={homePath}
          className={styles.form}
          onSubmit={(event) => {
            const city = new FormData(event.currentTarget).get("mjesto");
            if (typeof city !== "string" || !city.trim()) {
              event.preventDefault();
              return;
            }
            chooseCity();
          }}
        >
          <label htmlFor="home-place" className={styles.srOnly}>
            {t("Grad ili mjesto")}
          </label>
          <input
            id="home-place"
            name="mjesto"
            placeholder={t("Grad ili mjesto")}
            defaultValue={place}
            maxLength={100}
            required
          />
          <button type="submit" aria-label={t("Prikaži djelatnosti u ovom mjestu")}>
            <Icon name="search" />
          </button>
        </Form>
      </details>
    </div>
  );
}

export function HomeNearbyResults({ exampleId }: { exampleId?: string }) {
  const t = useT();
  const { businesses, state, place, useGps, location, refresh, retryRefresh } = useNearby();
  if (state === "unavailable")
    return (
      <>
        <HomeEmptyState>{t("Imenik trenutno nije dostupan.")}</HomeEmptyState>
        {useGps && (
          <button onClick={retryRefresh} type="button" className={styles.more}>
            {t("Pokušaj ponovo")}
          </button>
        )}
      </>
    );
  if (state === "loading")
    return (
      <HomeEmptyState icon="pin">
        <span role="status">{t("Tražimo djelatnosti u blizini…")}</span>
      </HomeEmptyState>
    );
  if (state === "waiting")
    return location.permission === "denied" || location.status === "unavailable" ? (
      <NearbyWithoutLocation denied={location.permission === "denied"} />
    ) : null;
  if (!businesses.length)
    return (
      <div className={styles.group}>
        <p className={homeStyles.availability}>
          {refresh
            ? t("Nema rezultata za prethodnu lokaciju.")
            : useGps
              ? t("U tvojoj blizini još nema objavljenih djelatnosti.")
              : t("Još nema objavljenih djelatnosti za {place}.", { place })}
        </p>
        <Link className={homeStyles.subtleLink} href="/pretraga">
          {t("Pretraži djelatnosti")}
        </Link>
        {refresh === "failed" && (
          <button onClick={retryRefresh} type="button" className={styles.more}>
            {t("Pokušaj ponovo")}
          </button>
        )}
      </div>
    );
  return <NearbyCards exampleId={exampleId} />;
}

const quickCities = ["Sarajevo", "Tuzla", "Zenica", "Mostar", "Banja Luka", "Bihać"];

/** Without a location the section still offers a one-tap way to see businesses. */
function NearbyWithoutLocation({ denied }: { denied: boolean }) {
  const t = useT();
  return (
    <div className={styles.group}>
      <p className={homeStyles.availability}>
        {denied
          ? t("Lokacija je isključena. Odaberi grad ili je uključi u postavkama preglednika.")
          : t("Lokacija nije dostupna. Odaberi grad.")}
      </p>
      <nav className={styles.cities} aria-label={t("Brzi izbor grada")}>
        {quickCities.map((city) => (
          <Link key={city} href={homePlacePath(city)} scroll={false}>
            {city}
          </Link>
        ))}
      </nav>
      <Link className={homeStyles.subtleLink} href="/pretraga">
        {t("Sve djelatnosti")}
      </Link>
    </div>
  );
}

function NearbyCards({ exampleId }: { exampleId?: string }) {
  const { businesses, hasMore, useGps, place, refresh, pagination, loadMore, retryRefresh } =
    useNearby();
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const moreAvailable = businesses.length > 6 || hasMore;
  const featured = businesses.filter((business) => business.localFeatured);
  const others = businesses.filter((business) => !business.localFeatured);
  const sample = others.find((business) => business.id === exampleId);
  // "Istaknuto" on the home is the administration's choice only (owner 2026-12-01): a paid
  // promotion may still order the list but never carries the tag here.
  const ordered = (
    sample
      ? [...featured, sample, ...others.filter((business) => business.id !== sample.id)]
      : [...featured, ...others]
  ).map((business) => (business.featured ? { ...business, featured: false } : business));
  const selected = expanded ? ordered : ordered.slice(0, 6);
  return (
    <>
      {/* The wide home shows the panel instead of the rail (canvas Početna, 2026-12-01). */}
      <div className={homeStyles.webOnly}>
        <HomeNearbyPanel businesses={ordered} />
      </div>
      <div className={homeStyles.phoneOnly}>
        <HomeBusinessRail
          label={t("Djelatnosti u blizini")}
          cards={selected.map((business) => (
            <DirectoryResultCard
              key={business.id}
              business={business}
              compact
              example={business.id === sample?.id}
            />
          ))}
          expanded={expanded}
        />
        {!useGps && moreAvailable && (
          <Link className={styles.more} href={`/pretraga?mjesto=${encodeURIComponent(place)}`}>
            {t("Sve djelatnosti u ovom mjestu")}
          </Link>
        )}
        {useGps && !expanded && moreAvailable && (
          <button className={styles.more} onClick={() => setExpanded(true)} type="button">
            {t("Sve u blizini")}
          </button>
        )}
        {useGps && expanded && hasMore && refresh !== "failed" && (
          <button
            className={styles.more}
            type="button"
            disabled={refresh === "pending" || pagination === "pending"}
            onClick={loadMore}
          >
            {pagination === "failed"
              ? t("Pokušaj ponovo")
              : pagination === "pending"
                ? t("Učitavanje…")
                : t("Prikaži još")}
          </button>
        )}
        {refresh === "failed" && (
          <button className={styles.more} type="button" onClick={retryRefresh}>
            {t("Pokušaj ponovo")}
          </button>
        )}
      </div>
    </>
  );
}
