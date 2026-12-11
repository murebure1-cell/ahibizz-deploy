"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import {
  createModerationAdminApi,
  issuedWarningsPath,
  ModerationClientError,
  newWarningPath,
  type WarningBusinesses,
} from "../../lib/moderation";
import { AdminScreen, AdminTable, Empty, ErrorBox, SkeletonRows, Who } from "../admin/AdminKit";
import kit from "../admin/kit.module.css";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { WarningDots } from "./AccountWarnings";
import look from "./warnings.module.css";

function failure(error: unknown): string {
  const status = error instanceof ModerationClientError ? error.status : 0;
  if (status === 401) return msg("Prijava više nije dostupna. Prijavi se ponovo.");
  if (status === 403) return msg("Nemaš pristup ovoj radnji.");
  return msg("Djelatnosti se nisu učitale. Pokušaj ponovo.");
}

/**
 * "Nova opomena" without a business (prototype v5 "opomene/nova", owner 2026-12-11): the
 * administration first picks a published business, then the existing new-warning screen opens
 * for it. Each row names the owner and the count to three (owner, 2026-12-11, "DA"), read by the
 * administration's own moderation API; nothing is written here, and the warning rules are those
 * of the next screen.
 */
export function WarningBusinessPicker({ operatorId }: { operatorId: string }) {
  const t = useT();
  const api = useRef(createModerationAdminApi());
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [page, setPage] = useState(0);
  const [list, setList] = useState<WarningBusinesses | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  // As in the prototype the list follows the search while typing, a moment after the last key.
  useEffect(() => {
    const text = query.trim();
    if (text === asked) return;
    const timer = setTimeout(() => {
      setAsked(text);
      setPage(0);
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
        const found = await api.current.warningBusinesses(
          page,
          asked,
          operatorId,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setList(found);
        setLoading(false);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setList(null);
        setError(failure(cause));
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [asked, page, attempt, operatorId]);

  function search(text: string) {
    setQuery(text);
    setAsked(text.trim());
    setPage(0);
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
            <span className={kit.sr}>{t("Naziv djelatnosti ili vlasnik")}</span>
            <Icon name="search" aria-hidden="true" />
            <input
              className={kit.input}
              type="search"
              value={query}
              maxLength={80}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("Naziv djelatnosti ili vlasnik")}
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
        ) : page > 0 ? (
          <Empty
            icon="grid"
            title={t("Na ovoj stranici nema djelatnosti.")}
            action={
              <button type="button" className="button" onClick={() => setPage(0)}>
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
            columns={[{ label: t("Djelatnost") }, { label: t("Vlasnik") }, { label: t("Opomene") }]}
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
              cells: [
                [
                  business.ownerName ? <bdi key="owner">{business.ownerName}</bdi> : "—",
                  t("Vlasnik"),
                ],
                [
                  <span key="count" className={look.count}>
                    <WarningDots count={business.count} suspended={false} />
                    <span>{t("{count} od 3", { count: business.count })}</span>
                  </span>,
                  t("Opomene"),
                ],
              ],
            }))}
          />
          {(page > 0 || list.hasMore) && (
            <nav className={kit.pager} aria-label={t("Stranice")}>
              {page > 0 && (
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
