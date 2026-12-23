"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { contentPaths } from "../../lib/admin-navigation";
import {
  AdminRequestError,
  adminActorRequest,
  record,
  responseData,
} from "../../lib/admin-responses";
import { panel } from "../ui/Panel";
import { AdminScreen } from "./AdminScreen";
import table from "./admin-table.module.css";
import styles from "./business-category.module.css";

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
  if (status === 401) return "Prijava više nije dostupna. Prijavi se ponovo.";
  if (status === 403) return "Nemaš pristup ovoj radnji.";
  if (code === "VERSION_CONFLICT") return "Djelatnost je u međuvremenu izmijenjena. Učitaj ponovo.";
  if (code === "REVIEW_REQUIRED") return "Izmjene vlasnika čekaju pregled; prvo njih riješi.";
  return "Radnja nije uspjela. Ništa nije sačuvano; pokušaj ponovo.";
}

/**
 * "Kategorije djelatnosti", for the administration (the owner's decision of 2026-12-06): the
 * published businesses with their category, and a choice of main category and subcategory for
 * each. Saving is the administration's ordinary edit of a business (PATCH /api/directory/mine,
 * audited as "owner-update"); nothing else about the business changes, and no mail is sent.
 * Not drawn on the canvas; built from the list screens' own parts.
 */
export function BusinessCategory({ operatorId }: { operatorId: string }) {
  const request = useRef(adminActorRequest(operatorId));
  const [categories, setCategories] = useState<Category[]>([]);
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [onlyBare, setOnlyBare] = useState(true);
  const [busy, setBusy] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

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
  }, [asked]);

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
  return (
    <AdminScreen
      tools={
        <Link href={contentPaths.categories} prefetch={false} className={panel.quiet}>
          Uredi kategorije
        </Link>
      }
    >
      <p className={panel.lead}>
        Promijeni kategoriju ili potkategoriju objavljene djelatnosti. Vlasnik ne dobija poruku.
      </p>
      <form
        className={styles.search}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          setAsked(query.trim());
        }}
      >
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Naziv djelatnosti"
          aria-label="Naziv djelatnosti"
          maxLength={120}
        />
        <button type="submit" className="button button-primary">
          Traži
        </button>
      </form>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={onlyBare}
          onChange={(event) => setOnlyBare(event.target.checked)}
        />
        Samo djelatnosti bez potkategorije
      </label>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {businesses === null && !error && <p className={panel.lead}>Učitavanje…</p>}
      {businesses !== null && shown.length === 0 && (
        <p className={panel.lead}>Nema djelatnosti za prikaz.</p>
      )}
      {/* As drawn on "Računar": one table, the category and subcategory chosen in the row. */}
      <ul className={`${table.box} ${table.inset}`}>
        {shown.length > 0 && (
          <li className={`${table.tr} ${table.th}`} aria-hidden="true">
            <span className={table.c}>Djelatnost</span>
            <span className={`${table.c} ${styles.selectsHead}`}>Kategorija · potkategorija</span>
            <span className={table.fix} style={{ "--w": "90px" } as CSSProperties} />
          </li>
        )}
        {shown.map((business) => (
          <li key={business.id} className={table.tr}>
            <span className={table.c}>
              <b>{business.title}</b>
              {business.city && <small>{business.city}</small>}
            </span>
            <div className={`${styles.selects} ${table.c}`}>
              <select
                aria-label={`Kategorija: ${business.title}`}
                value={business.categoryId}
                disabled={busy !== ""}
                onChange={(event) => void save(business, event.target.value, null)}
              >
                {main.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              <select
                aria-label={`Potkategorija: ${business.title}`}
                value={business.subcategoryId ?? ""}
                disabled={busy !== ""}
                onChange={(event) =>
                  void save(business, business.categoryId, event.target.value || null)
                }
              >
                <option value="">Bez potkategorije</option>
                {categories
                  .filter((category) => category.parentId === business.categoryId)
                  .map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
              </select>
            </div>
            <span
              className={`${styles.state} ${table.fix}`}
              style={{ "--w": "90px" } as CSSProperties}
              role="status"
            >
              {busy === business.id ? "Čuvam…" : saved === business.id ? "Sačuvano ✓" : ""}
            </span>
          </li>
        ))}
      </ul>
    </AdminScreen>
  );
}
