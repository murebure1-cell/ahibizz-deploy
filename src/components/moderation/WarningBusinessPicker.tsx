"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { issuedWarningsPath } from "../../lib/admin-tabs";
import { businessMediaUrl, readBusinessMediaSummary } from "../../lib/business-media";
import { msg } from "../../lib/i18n/translate";
import { newWarningPath } from "../../lib/moderation";
import { AdminScreen, AdminTable, Empty, ErrorBox, SkeletonRows, Who } from "../admin/AdminKit";
import kit from "../admin/kit.module.css";
import { AdminRequestError, adminActorRequest, record, responseData } from "../admin/responses";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import look from "./warnings.module.css";

type Business = { id: string; title: string; city: string | null; photo: string | null };

// The directory read takes 20 or 50 a page.
const pageSize = 50;

/** The logo, else the cover, as the public profile shows it; none draws the initials. */
function photoOf(id: string, media: unknown): string | null {
  try {
    const summary = readBusinessMediaSummary(media);
    const asset = summary.logo ?? summary.cover;
    return asset ? businessMediaUrl(id, asset) : null;
  } catch {
    return null;
  }
}

function readBusiness(value: unknown): Business {
  if (!record(value) || typeof value.id !== "string" || typeof value.title !== "string")
    throw new AdminRequestError(502);
  return {
    id: value.id,
    title: value.title,
    city: typeof value.city === "string" && value.city.trim() ? value.city : null,
    photo: photoOf(value.id, value.media),
  };
}

function failure(error: unknown): string {
  const status = error instanceof AdminRequestError ? error.status : 0;
  if (status === 401) return msg("Prijava više nije dostupna. Prijavi se ponovo.");
  if (status === 403) return msg("Nemaš pristup ovoj radnji.");
  return msg("Djelatnosti se nisu učitale. Pokušaj ponovo.");
}

/**
 * "Nova opomena" without a business (prototype v5 "opomene/nova", owner 2026-12-11): the
 * administration first picks a published business, then the existing new-warning screen opens
 * for it. The list is the administration's ordinary read of published businesses; nothing is
 * written here, and the warning rules are those of the next screen.
 */
export function WarningBusinessPicker({ operatorId }: { operatorId: string }) {
  const t = useT();
  const request = useRef(adminActorRequest(operatorId));
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<{ items: Business[]; hasMore: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  // As in the prototype the list follows the search while typing, a moment after the last key.
  useEffect(() => {
    const text = query.trim();
    if (text === asked) return;
    const timer = setTimeout(() => {
      setAsked(text);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [query, asked]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt reads the list again.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void (async () => {
      try {
        const data = await responseData(
          await request.current(
            `/api/directory/admin?${new URLSearchParams({
              status: "published",
              page: String(page),
              pageSize: String(pageSize),
              ...(asked ? { q: asked } : {}),
            })}`,
            { signal: controller.signal },
          ),
        );
        if (!Array.isArray(data.items)) throw new AdminRequestError(502);
        if (controller.signal.aborted) return;
        setList({ items: data.items.map(readBusiness), hasMore: data.hasMore === true });
        setLoading(false);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setList(null);
        setError(failure(cause));
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [asked, page, attempt]);

  function search(text: string) {
    setQuery(text);
    setAsked(text.trim());
    setPage(1);
  }

  return (
    <AdminScreen
      detail
      title={t("Nova opomena")}
      description={t(
        "Izaberi objavljenu djelatnost. Opomena se daje djelatnosti, ne cijelom nalogu.",
      )}
      backHref={issuedWarningsPath}
      backLabel={t("Nazad na opomene")}
    >
      <div className={kit.toolbar}>
        <form
          className={look.searchForm}
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            search(query);
          }}
        >
          <label className={kit.search}>
            <span className={kit.sr}>{t("Naziv djelatnosti ili grad")}</span>
            <Icon name="search" aria-hidden="true" />
            <input
              className={kit.input}
              type="search"
              value={query}
              maxLength={120}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("Naziv djelatnosti ili grad")}
            />
          </label>
        </form>
      </div>
      {error ? (
        <ErrorBox text={t(error)} onRetry={() => setAttempt((value) => value + 1)} />
      ) : !list ? (
        <SkeletonRows />
      ) : list.items.length === 0 ? (
        asked ? (
          <Empty
            icon="search"
            title={t("Ništa ne odgovara pretrazi.")}
            text={t("Provjeri slova ili pretraži po drugom dijelu imena.")}
            action={
              <button type="button" className="button" onClick={() => search("")}>
                {t("Očisti pretragu")}
              </button>
            }
          />
        ) : page > 1 ? (
          <Empty
            icon="grid"
            title={t("Na ovoj stranici nema djelatnosti.")}
            action={
              <button type="button" className="button" onClick={() => setPage(1)}>
                {t("Na prvu stranicu")}
              </button>
            }
          />
        ) : (
          <Empty
            icon="grid"
            title={t("Nema objavljenih djelatnosti.")}
            text={t("Opomena se daje samo objavljenoj djelatnosti.")}
          />
        )
      ) : (
        <>
          <AdminTable
            label={t("Objavljene djelatnosti")}
            busy={loading}
            columns={[{ label: t("Djelatnost") }]}
            rows={list.items.map((business) => ({
              key: business.id,
              name: business.title,
              href: newWarningPath(business.id),
              first: (
                <Who
                  name={business.title}
                  src={business.photo}
                  sub={business.city ? <bdi>{business.city}</bdi> : undefined}
                  href={newWarningPath(business.id)}
                />
              ),
              cells: [],
            }))}
          />
          {(page > 1 || list.hasMore) && (
            <nav className={kit.pager} aria-label={t("Stranice")}>
              {page > 1 && (
                <button type="button" className="button" onClick={() => setPage(page - 1)}>
                  {t("Prethodna")}
                </button>
              )}
              {list.hasMore && (
                <button type="button" className="button" onClick={() => setPage(page + 1)}>
                  {t("Sljedeća")}
                </button>
              )}
            </nav>
          )}
        </>
      )}
    </AdminScreen>
  );
}
