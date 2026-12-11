"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { AdminScreen, AdminTable, Empty, ErrorBox, SkeletonRows, State, Who } from "./AdminKit";
import styles from "./business-category.module.css";
import kit from "./kit.module.css";
import { AdminRequestError, adminActorRequest, record, responseData } from "./responses";

type Category = { id: string; name: string; parentId: string | null };
type Business = {
  id: string;
  title: string;
  city: string | null;
  categoryId: string;
  subcategoryId: string | null;
  version: number;
};

function readBusiness(value: unknown): Business {
  if (
    !record(value) ||
    typeof value.id !== "string" ||
    typeof value.title !== "string" ||
    typeof value.categoryId !== "string" ||
    (value.subcategoryId !== null && typeof value.subcategoryId !== "string") ||
    !Number.isInteger(value.version)
  )
    throw new AdminRequestError(502);
  return {
    id: value.id,
    title: value.title,
    city: typeof value.city === "string" ? value.city : null,
    categoryId: value.categoryId,
    subcategoryId: value.subcategoryId,
    version: value.version as number,
  };
}

function failure(error: unknown): string {
  const status = error instanceof AdminRequestError ? error.status : 0;
  const code = error instanceof AdminRequestError ? error.code : "";
  if (status === 401) return msg("Prijava više nije dostupna. Prijavi se ponovo.");
  if (status === 403) return msg("Nemaš pristup ovoj radnji.");
  if (code === "VERSION_CONFLICT")
    return msg("Djelatnost je u međuvremenu izmijenjena. Učitaj ponovo.");
  if (code === "REVIEW_REQUIRED") return msg("Izmjene vlasnika čekaju pregled; prvo njih riješi.");
  return msg("Radnja nije uspjela. Ništa nije sačuvano; pokušaj ponovo.");
}

/**
 * "Kategorije djelatnosti", for the administration (the owner's decision of 2026-12-06): the
 * published businesses with their category, and a choice of main category and subcategory for
 * each. Saving is the administration's ordinary edit of a business (PATCH /api/directory/mine,
 * audited as "owner-update"); nothing else about the business changes, and no mail is sent.
 * Drawn as prototype v5 "katalog/kategorije": a table of businesses, each with its two choices.
 */
export function BusinessCategory({ operatorId }: { operatorId: string }) {
  const t = useT();
  const request = useRef(adminActorRequest(operatorId));
  const [categories, setCategories] = useState<Category[]>([]);
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [onlyBare, setOnlyBare] = useState(true);
  const [busy, setBusy] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt reads the list again.
  useEffect(() => {
    const controller = new AbortController();
    setBusinesses(null);
    setError("");
    void (async () => {
      try {
        const list = await responseData(
          await request.current(
            `/api/directory/admin?${new URLSearchParams({
              status: "published",
              pageSize: "50",
              ...(asked ? { q: asked } : {}),
            })}`,
            { signal: controller.signal },
          ),
        );
        const all = await responseData(
          await request.current("/api/directory/categories", { signal: controller.signal }),
        );
        if (!Array.isArray(list.items) || !Array.isArray(all.categories))
          throw new AdminRequestError(502);
        if (controller.signal.aborted) return;
        setCategories(all.categories as Category[]);
        setBusinesses(list.items.map(readBusiness));
      } catch (cause) {
        if (!controller.signal.aborted) setError(failure(cause));
      }
    })();
    return () => controller.abort();
  }, [asked, attempt]);

  async function save(business: Business, categoryId: string, subcategoryId: string | null) {
    if (busy) return;
    setBusy(business.id);
    setSaved("");
    setError("");
    try {
      const data = await responseData(
        await request.current(`/api/directory/mine/${business.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expectedVersion: business.version, categoryId, subcategoryId }),
        }),
      );
      const next = readBusiness(data.business);
      setBusinesses(
        (current) => current?.map((item) => (item.id === next.id ? next : item)) ?? null,
      );
      setSaved(business.id);
    } catch (cause) {
      setError(failure(cause));
    } finally {
      setBusy("");
    }
  }

  const main = categories.filter((category) => category.parentId === null);
  const shown = (businesses ?? []).filter(
    (business) => !onlyBare || !business.subcategoryId || saved === business.id,
  );
  const loading = businesses === null && !error;
  return (
    <AdminScreen
      title={t("Kategorije djelatnosti")}
      backHref="/administracija"
      backLabel={t("Nazad")}
    >
      <div className={kit.toolbar}>
        <p className={`${kit.quiet} ${styles.lead}`}>
          {t(
            "Promijeni kategoriju ili potkategoriju objavljene djelatnosti. Vlasnik ne dobija poruku.",
          )}
        </p>
        <label className={styles.tick}>
          <input
            type="checkbox"
            checked={onlyBare}
            onChange={(event) => setOnlyBare(event.target.checked)}
          />
          <span>{t("Samo djelatnosti bez potkategorije")}</span>
        </label>
      </div>
      <form
        className={styles.search}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          setAsked(query.trim());
        }}
      >
        <span className={kit.search}>
          <Icon name="search" />
          <input
            className={kit.input}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Naziv djelatnosti")}
            aria-label={t("Naziv djelatnosti")}
            maxLength={120}
          />
        </span>
        <button type="submit" className="button">
          {t("Traži")}
        </button>
      </form>
      {error && businesses === null ? (
        <ErrorBox text={t(error)} onRetry={() => setAttempt((value) => value + 1)} />
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <>
          {error && (
            <p className={styles.error} role="alert">
              {t(error)}
            </p>
          )}
          {shown.length === 0 ? (
            <Empty
              icon="grid"
              title={
                onlyBare
                  ? t("Sve djelatnosti imaju potkategoriju.")
                  : t("Nema djelatnosti za prikaz.")
              }
              action={
                onlyBare ? (
                  <button type="button" className="button" onClick={() => setOnlyBare(false)}>
                    {t("Prikaži sve")}
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className={styles.table}>
              <AdminTable
                label={t("Kategorije djelatnosti")}
                columns={[
                  { label: t("Djelatnost") },
                  { label: t("Kategorija") },
                  { label: t("Potkategorija") },
                  { label: t("Stanje") },
                ]}
                rows={shown.map((business) => ({
                  key: business.id,
                  name: business.title,
                  first: <Who name={business.title} sub={business.city ?? undefined} />,
                  cells: [
                    [
                      <select
                        key="k"
                        className={`${kit.input} ${styles.select}`}
                        aria-label={t("Kategorija za {naziv}", { naziv: business.title })}
                        value={business.categoryId}
                        disabled={busy !== ""}
                        onChange={(event) => void save(business, event.target.value, null)}
                      >
                        {main.map((category) => (
                          <option key={category.id} value={category.id}>
                            {t(category.name)}
                          </option>
                        ))}
                      </select>,
                      t("Kategorija"),
                    ],
                    [
                      <select
                        key="p"
                        className={`${kit.input} ${styles.select}`}
                        aria-label={t("Potkategorija za {naziv}", { naziv: business.title })}
                        value={business.subcategoryId ?? ""}
                        disabled={busy !== ""}
                        onChange={(event) =>
                          void save(business, business.categoryId, event.target.value || null)
                        }
                      >
                        <option value="">{t("Bez potkategorije")}</option>
                        {categories
                          .filter((category) => category.parentId === business.categoryId)
                          .map((category) => (
                            <option key={category.id} value={category.id}>
                              {t(category.name)}
                            </option>
                          ))}
                      </select>,
                      t("Potkategorija"),
                    ],
                    [
                      <span key="s" role="status">
                        {busy === business.id ? (
                          <span className={kit.quiet}>{t("Čuvam…")}</span>
                        ) : saved === business.id ? (
                          <State tone="ok">{t("Sačuvano")}</State>
                        ) : null}
                      </span>,
                      t("Stanje"),
                    ],
                  ],
                }))}
              />
            </div>
          )}
        </>
      )}
    </AdminScreen>
  );
}
