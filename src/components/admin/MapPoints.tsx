"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { businessLocationBatchPath } from "../../lib/admin-navigation";
import {
  AdminRequestError,
  adminActorRequest,
  record,
  responseData,
} from "../../lib/admin-responses";
import { googlePlaceApi } from "../../lib/google-places";
import {
  lookUpMapPoints,
  type MapPointBusiness,
  type MapPointReason,
  type MapPointVerdict,
  type MapPointWrite,
} from "../../lib/map-points";
import { type GooglePlaceApi, readGeocoderResults } from "../../lib/place-search";
import { useI18n } from "../i18n/LocaleProvider";
import { PanelItem, PanelList, PanelSection, panel } from "../ui/Panel";
import { AdminScreen } from "./AdminScreen";
import styles from "./content-admin.module.css";

const api = "/api/admin/map-points";
/** As many as one write accepts (server/directory/validation.ts, mapPointItems). */
const writeSize = 50;

const reasonText: Record<MapPointReason, string> = {
  "no-number": "U adresi nema kućnog broja",
  "no-street": "U adresi nema ulice",
  "no-city": "Djelatnost nema upisan grad",
  "not-found": "Adresa nije pronađena",
  "street-only": "Pronađena je samo ulica, bez kućnog broja",
  "city-only": "Pronađeno je samo mjesto, ne adresa",
  imprecise: "Adresa je pronađena samo približno",
  partial: "Adresa se samo djelimično podudara",
  "city-mismatch": "Grad se ne podudara",
  "country-mismatch": "Država se ne podudara",
  unavailable: "Pretraga adresa nije odgovorila",
};
const skipText: Record<string, string> = {
  HAS_POINT: "Već ima tačku",
  VERSION_CONFLICT: "Djelatnost je u međuvremenu izmijenjena",
  NOT_PUBLISHED: "Više nije objavljena",
  NO_ADDRESS: "Više nema adresu",
  REVIEW_REQUIRED: "Izmjene vlasnika čekaju pregled",
  NOT_FOUND: "Djelatnost više ne postoji",
};

function failure(error: unknown): string {
  const status = error instanceof AdminRequestError ? error.status : 0;
  if (status === 401) return "Prijava više nije dostupna. Prijavi se ponovo.";
  if (status === 403) return "Nemaš pristup ovoj radnji.";
  return "Radnja nije uspjela. Ništa nije potvrđeno; provjeri i pokušaj ponovo.";
}

function readBusinesses(data: Record<string, unknown>): MapPointBusiness[] {
  if (!Array.isArray(data.businesses)) throw new AdminRequestError(502);
  return data.businesses.map((value): MapPointBusiness => {
    if (
      !record(value) ||
      typeof value.id !== "string" ||
      typeof value.title !== "string" ||
      typeof value.addressLine !== "string" ||
      (value.city !== null && typeof value.city !== "string") ||
      (value.countryCode !== null && typeof value.countryCode !== "string") ||
      !Number.isInteger(value.version)
    )
      throw new AdminRequestError(502);
    return {
      id: value.id,
      title: value.title,
      addressLine: value.addressLine,
      city: value.city,
      countryCode: value.countryCode,
      version: value.version as number,
    };
  });
}

function readWrites(data: Record<string, unknown>): MapPointWrite[] {
  if (!Array.isArray(data.results)) throw new AdminRequestError(502);
  return data.results.map((value): MapPointWrite => {
    if (!record(value) || typeof value.businessId !== "string") throw new AdminRequestError(502);
    if (value.result === "set" && Number.isInteger(value.version))
      return { businessId: value.businessId, result: "set", version: value.version as number };
    if (value.result === "skipped" && typeof value.reason === "string")
      return { businessId: value.businessId, result: "skipped", reason: value.reason };
    throw new AdminRequestError(502);
  });
}

function stated(business: MapPointBusiness): string {
  return [business.addressLine, business.city].filter(Boolean).join(", ");
}

/**
 * "Tačke na mapi", for the administration (the owner's decision of 2026-12-05): the published
 * businesses that state an address and have no point on the map are looked up one after another
 * in the app's own address search. Those whose address is exact (lib/map-points.ts) are offered
 * with a tick each; one press, confirmed on the page, sets their points. The rest is listed
 * with the reason and gets nothing.
 *
 * `fixture` is for the local preview only: it shows a result without a server or a lookup.
 */
export function MapPoints({
  operatorId,
  fixture,
}: {
  operatorId: string;
  fixture?: {
    businesses: MapPointBusiness[];
    verdicts: Record<string, MapPointVerdict>;
    writes?: MapPointWrite[];
  };
}) {
  const { locale } = useI18n();
  const language = useRef(locale);
  const request = useRef(adminActorRequest(operatorId));
  const [round, setRound] = useState(0);
  const [businesses, setBusinesses] = useState<MapPointBusiness[] | null>(
    fixture?.businesses ?? null,
  );
  const [more, setMore] = useState(false);
  const [verdicts, setVerdicts] = useState<Record<string, MapPointVerdict>>(
    fixture?.verdicts ?? {},
  );
  const [looking, setLooking] = useState(!fixture);
  const [left, setLeft] = useState<string[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [writes, setWrites] = useState<MapPointWrite[] | null>(fixture?.writes ?? null);
  const [error, setError] = useState("");

  // `round` starts the check again; nothing else restarts it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    if (fixture) return;
    const controller = new AbortController();
    setBusinesses(null);
    setVerdicts({});
    setLeft([]);
    setAgreed(false);
    setWrites(null);
    setError("");
    setLooking(true);
    void (async () => {
      try {
        const data = await responseData(await request.current(api, { signal: controller.signal }));
        const list = readBusinesses(data);
        if (controller.signal.aborted) return;
        setBusinesses(list);
        setMore(data.more === true);
        // Google's Geocoder, loaded once for the run; when it cannot be loaded every question
        // fails and the rows say that the search did not answer.
        let google: Promise<GooglePlaceApi> | null = null;
        await lookUpMapPoints({
          businesses: list,
          search: async (query) => {
            google ??= googlePlaceApi(language.current);
            return readGeocoderResults(await (await google).geocode(query));
          },
          signal: controller.signal,
          onVerdict: (id, verdict) => setVerdicts((current) => ({ ...current, [id]: verdict })),
        });
        if (!controller.signal.aborted) setLooking(false);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(failure(cause));
        setLooking(false);
      }
    })();
    return () => controller.abort();
  }, [round]);

  const list = businesses ?? [];
  const exact = list.flatMap((business) => {
    const verdict = verdicts[business.id];
    return verdict?.exact ? [{ business, verdict }] : [];
  });
  const inexact = list.flatMap((business) => {
    const verdict = verdicts[business.id];
    return verdict && !verdict.exact ? [{ business, verdict }] : [];
  });
  const chosen = exact.filter(({ business }) => !left.includes(business.id));
  const checked = Object.keys(verdicts).length;

  async function write() {
    if (busy || !agreed || chosen.length === 0) return;
    setBusy(true);
    setError("");
    const done: MapPointWrite[] = [];
    try {
      for (let start = 0; start < chosen.length; start += writeSize) {
        const items = chosen.slice(start, start + writeSize).map(({ business, verdict }) => ({
          businessId: business.id,
          latitude: verdict.point.latitude,
          longitude: verdict.point.longitude,
          version: business.version,
        }));
        const data = await responseData(
          await request.current(api, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items }),
            signal: AbortSignal.timeout(60000),
          }),
        );
        done.push(...readWrites(data));
      }
    } catch (cause) {
      setError(failure(cause));
    } finally {
      // What was answered before a failure is shown; a new check shows the true state.
      if (done.length) setWrites(done);
      setBusy(false);
    }
  }

  return (
    <AdminScreen
      tools={
        <Link href={businessLocationBatchPath} prefetch={false} className={panel.quiet}>
          Lokacije iz datoteke
        </Link>
      }
    >
      <p className={panel.lead}>
        Objavljene djelatnosti s adresom, a bez tačke na mapi. Tačku dobija samo ona čija je adresa
        tačna: ulica i kućni broj u navedenom gradu.
      </p>
      {looking && (
        <p className={panel.note} role="status">
          {businesses === null
            ? "Učitavamo djelatnosti…"
            : `Tražimo adrese: ${checked} od ${list.length}…`}
        </p>
      )}
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      {!looking && businesses !== null && list.length === 0 && (
        <PanelList>
          <p className={panel.empty}>
            Nema objavljenih djelatnosti s adresom, a bez tačke na mapi.
          </p>
        </PanelList>
      )}

      {writes ? (
        <PanelSection title="Rezultat" count={writes.length}>
          <PanelList>
            {writes.map((line) => {
              const business = list.find((item) => item.id === line.businessId);
              const set = line.result === "set";
              return (
                <PanelItem
                  key={line.businessId}
                  title={<bdi>{business?.title ?? line.businessId}</bdi>}
                  sub={
                    <span className={panel.wrap}>
                      {set
                        ? business && <bdi>{stated(business)}</bdi>
                        : (skipText[line.reason] ?? "Nije upisano")}
                    </span>
                  }
                  end={
                    <span className={panel.tone} data-tone={set ? "accent" : "warn"}>
                      {set ? "Postavljeno" : "Preskočeno"}
                    </span>
                  }
                />
              );
            })}
          </PanelList>
        </PanelSection>
      ) : (
        exact.length > 0 && (
          <PanelSection title="Tačna adresa" count={exact.length}>
            <PanelList>
              {exact.map(({ business, verdict }) => (
                <PanelItem
                  key={business.id}
                  title={<bdi>{business.title}</bdi>}
                  sub={
                    <span className={panel.wrap}>
                      <bdi>{stated(business)}</bdi>
                      <br />
                      Pronađeno: <bdi>{verdict.found}</bdi> ·{" "}
                      {verdict.precision === "rooftop" ? "do kuće" : "procijenjeno duž ulice"} ·{" "}
                      <a
                        className={panel.inline}
                        href={`https://www.google.com/maps?q=${verdict.point.latitude},${verdict.point.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Pogledaj na mapi
                      </a>
                    </span>
                  }
                  end={
                    <span className={styles.check}>
                      <input
                        type="checkbox"
                        aria-label={`Postavi tačku: ${business.title}`}
                        checked={!left.includes(business.id)}
                        disabled={busy || looking || Boolean(fixture)}
                        onChange={(event) =>
                          setLeft((current) =>
                            event.target.checked
                              ? current.filter((id) => id !== business.id)
                              : [...current, business.id],
                          )
                        }
                      />
                    </span>
                  }
                />
              ))}
            </PanelList>
          </PanelSection>
        )
      )}

      {!writes && !looking && exact.length > 0 && (
        <section className={panel.card} aria-label="Postavljanje tačaka">
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={agreed}
              disabled={busy || chosen.length === 0 || Boolean(fixture)}
              onChange={(event) => setAgreed(event.target.checked)}
            />
            Potvrđujem: označenim djelatnostima postavlja se tačka na mapi s pronađene adrese.
            Vlasnik je kasnije može pomjeriti.
          </label>
          <div className={styles.actions}>
            <button
              className={panel.main}
              type="button"
              disabled={busy || !agreed || chosen.length === 0}
              aria-busy={busy}
              onClick={() => void write()}
            >
              {busy ? "Postavljamo tačke…" : `Postavi tačke (${chosen.length})`}
            </button>
          </div>
          <p className={styles.hint}>Ne šalje se nijedan email i ne dodjeljuje nijedna oznaka.</p>
        </section>
      )}

      {!writes && inexact.length > 0 && (
        <PanelSection title="Adresa nije tačna" count={inexact.length}>
          <PanelList>
            {inexact.map(({ business, verdict }) => (
              <PanelItem
                key={business.id}
                title={<bdi>{business.title}</bdi>}
                sub={
                  <span className={panel.wrap}>
                    <bdi>{stated(business)}</bdi>
                    {verdict.found && (
                      <>
                        <br />
                        Pronađeno: <bdi>{verdict.found}</bdi>
                      </>
                    )}
                    <br />
                    <span className={panel.tone} data-tone="warn">
                      {reasonText[verdict.reason]}
                    </span>
                  </span>
                }
              />
            ))}
          </PanelList>
        </PanelSection>
      )}
      {more && (
        <p className={panel.note} role="status">
          Prikazano je prvih 200. Ostale se vide nakon nove provjere.
        </p>
      )}

      {!looking && !fixture && (writes || error || inexact.length > 0) && (
        <div className={styles.actions}>
          <button
            className={panel.quiet}
            type="button"
            disabled={busy}
            onClick={() => setRound((current) => current + 1)}
          >
            Provjeri ponovo
          </button>
        </div>
      )}
    </AdminScreen>
  );
}
