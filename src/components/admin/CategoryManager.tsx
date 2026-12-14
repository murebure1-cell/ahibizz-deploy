"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import type { DirectoryCategory } from "../../server/directory/types";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Chip, Empty, Note, SkeletonRows } from "./AdminKit";
import styles from "./category-manager.module.css";
import kit from "./kit.module.css";
import {
  type AdminRequest,
  AdminRequestError,
  accountProfile,
  adminAccessDenied,
  adminActorRequest,
  browserAdminRequest,
  category,
  categoryCounts,
  categoryList,
  categorySlug,
  errorMessage,
  responseData,
} from "./responses";

type Props = { expectedAccountId?: string; request?: AdminRequest };
export function CategoryManager(props: Props) {
  return <CategoryWorkspace key={props.expectedAccountId ?? "unavailable"} {...props} />;
}
/**
 * Kategorije (prototype v5 "sadrzaj/kategorije"): adding a category on the start side, the
 * existing ones beside it, each main category with its subcategories as chips.
 */
function CategoryWorkspace({ expectedAccountId, request: transport = browserAdminRequest }: Props) {
  const t = useT();
  const api = useMemo(
    () => adminActorRequest(expectedAccountId, transport),
    [expectedAccountId, transport],
  );
  const currentApi = useRef(api);
  currentApi.current = api;
  const [items, setItems] = useState<DirectoryCategory[] | null>(null);
  // How many businesses the public search finds in each main category (owner, 2026-12-11).
  const [counts, setCounts] = useState<ReadonlyMap<string, number> | null>(null);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [vehicleRental, setVehicleRental] = useState(false);
  const [accommodation, setAccommodation] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const live = useRef(false);
  const authority = useRef(0);
  const revision = useRef(0);
  const request = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const reading = useRef(false);
  const roots = (items ?? [])
    .filter((item) => item.parentId === null)
    .sort((a, b) => a.name.localeCompare(b.name, "bs"));
  const parent = roots.find((item) => item.id === parentId);

  const clearPrivate = useCallback((failure?: unknown) => {
    const dispatched = writing.current;
    authority.current++;
    revision.current++;
    request.current?.abort();
    writing.current = false;
    reading.current = false;
    setItems(null);
    setCounts(null);
    setName("");
    setParentId("");
    setVehicleRental(false);
    setAccommodation(false);
    setNotice("");
    setBusy(false);
    setLoading(false);
    setUncertain((previous) => (failure ? previous || dispatched : false));
    setError(failure ? errorMessage(failure) : "");
  }, []);

  const load = useCallback(async () => {
    if (writing.current) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const current = ++revision.current;
    const generation = authority.current,
      scoped = api;
    reading.current = true;
    setLoading(true);
    setError("");
    setItems(null);
    setCounts(null);
    try {
      const account = await responseData(
        await scoped("/api/account", { signal: controller.signal }),
      );
      if (!accountProfile(account.account) || account.account.id !== expectedAccountId)
        throw new AdminRequestError(401, "ACCOUNT_IDENTITY_CHANGED");
      if (account.account.role !== "owner") throw new AdminRequestError(403, "OWNER_REQUIRED");
      if (
        !live.current ||
        generation !== authority.current ||
        currentApi.current !== scoped ||
        controller.signal.aborted ||
        current !== revision.current
      )
        return;
      const response = await scoped("/api/directory/categories", {
        signal: controller.signal,
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
      });
      const data = await responseData(response);
      if (
        !live.current ||
        generation !== authority.current ||
        currentApi.current !== scoped ||
        controller.signal.aborted ||
        current !== revision.current
      )
        return;
      setItems(categoryList(data));
      setUncertain(false);
      // The counts are the administration's own read; without them the list still stands.
      try {
        const counted = await responseData(
          await scoped("/api/directory/admin/categories", {
            signal: controller.signal,
            cache: "no-store",
            credentials: "same-origin",
            redirect: "error",
          }),
        );
        if (
          live.current &&
          generation === authority.current &&
          currentApi.current === scoped &&
          !controller.signal.aborted &&
          current === revision.current
        )
          setCounts(categoryCounts(counted));
      } catch {
        if (live.current && current === revision.current) setCounts(null);
      }
    } catch (failure) {
      if (!live.current || generation !== authority.current || currentApi.current !== scoped)
        return;
      if (adminAccessDenied(failure)) {
        clearPrivate(failure);
        return;
      }
      if (live.current && !controller.signal.aborted && current === revision.current)
        setError(errorMessage(failure));
    } finally {
      if (
        live.current &&
        generation === authority.current &&
        currentApi.current === scoped &&
        current === revision.current
      ) {
        reading.current = false;
        setLoading(false);
      }
    }
  }, [api, expectedAccountId, clearPrivate]);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      authority.current++;
      revision.current++;
      request.current?.abort();
    };
  }, []);
  const previousApi = useRef(api);
  useEffect(() => {
    if (previousApi.current === api) return;
    previousApi.current = api;
    clearPrivate();
  }, [api, clearPrivate]);
  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current || reading.current || uncertain || !items) return;
    const value = name.trim();
    if (!value || value.length > 80 || (parentId && !parent)) {
      setError(msg("Provjeri naziv i glavnu kategoriju."));
      return;
    }
    const body = {
      name: value,
      slug: categorySlug(value, parent?.slug),
      ...(parent ? { parentId: parent.id } : {}),
      ...(vehicleRental && !parent?.vehicleRental ? { vehicleRental: true } : {}),
      ...(accommodation && !parent?.accommodation ? { accommodation: true } : {}),
    };
    writing.current = true;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const current = ++revision.current;
    const generation = authority.current,
      scoped = api;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await scoped("/api/directory/categories", {
        method: "POST",
        signal: controller.signal,
        credentials: "same-origin",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await responseData(response);
      if (
        !live.current ||
        generation !== authority.current ||
        currentApi.current !== scoped ||
        controller.signal.aborted ||
        current !== revision.current
      )
        return;
      const saved = data.category;
      if (
        response.status !== 201 ||
        !category(saved) ||
        saved.name !== body.name ||
        saved.slug !== body.slug ||
        saved.parentId !== (parent?.id ?? null) ||
        Boolean(saved.accommodation) !== Boolean(accommodation || parent?.accommodation) ||
        items.some((item) => item.id === saved.id || item.slug === saved.slug)
      )
        throw new AdminRequestError(502);
      setItems((previous) => [...(previous ?? []), saved]);
      setName("");
      setVehicleRental(false);
      setAccommodation(false);
      setNotice(parent ? msg("Podkategorija je dodana.") : msg("Glavna kategorija je dodana."));
    } catch (failure) {
      if (!live.current || generation !== authority.current || currentApi.current !== scoped)
        return;
      if (adminAccessDenied(failure)) {
        clearPrivate(failure);
        return;
      }
      if (live.current && !controller.signal.aborted && current === revision.current) {
        setError(errorMessage(failure));
        if (
          !(failure instanceof AdminRequestError) ||
          failure.status === 408 ||
          failure.status === 502 ||
          failure.status >= 500
        )
          setUncertain(true);
      }
    } finally {
      if (
        live.current &&
        generation === authority.current &&
        currentApi.current === scoped &&
        current === revision.current
      ) {
        writing.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <div className={styles.layout}>
      <section className={styles.card} aria-labelledby="admin-category-form-heading">
        <h2 id="admin-category-form-heading">{t("Dodaj kategoriju")}</h2>
        <form className={kit.form} onSubmit={save}>
          <fieldset className={styles.fields} disabled={busy || loading || !items || uncertain}>
            <label className={kit.field} htmlFor="admin-category-name">
              <span className={kit.fieldLabel}>{t("Naziv")}</span>
              <input
                id="admin-category-name"
                className={kit.input}
                name="name"
                required
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("Na primjer: Najam vozila")}
              />
            </label>
            <label className={kit.field} htmlFor="admin-category-parent">
              <span className={kit.fieldLabel}>{t("Pripada kategoriji")}</span>
              <select
                id="admin-category-parent"
                className={kit.input}
                value={parentId}
                onChange={(event) => setParentId(event.target.value)}
                aria-describedby="admin-category-parent-hint"
              >
                <option value="">{t("Nova glavna kategorija")}</option>
                {roots.map((item) => (
                  <option key={item.id} value={item.id}>
                    {t(item.name)}
                  </option>
                ))}
              </select>
              <small id="admin-category-parent-hint" className={kit.quiet}>
                {t(
                  "Izaberi glavnu kategoriju ako dodaješ potkategoriju, na primjer Sobe i apartmani u Smještaj.",
                )}
              </small>
            </label>
            <label className={kit.field} htmlFor="admin-category-rental">
              <span className={kit.fieldLabel}>{t("Najam vozila")}</span>
              <select
                id="admin-category-rental"
                className={kit.input}
                disabled={parent?.vehicleRental}
                value={vehicleRental || parent?.vehicleRental ? "on" : "off"}
                onChange={(event) => setVehicleRental(event.target.value === "on")}
              >
                <option value="off">{t("Isključeno")}</option>
                <option value="on">{t("Omogućeno u ovoj kategoriji")}</option>
              </select>
            </label>
            <label className={kit.field} htmlFor="admin-category-accommodation">
              <span className={kit.fieldLabel}>{t("Sobe i apartmani")}</span>
              <select
                id="admin-category-accommodation"
                className={kit.input}
                disabled={parent?.accommodation}
                value={accommodation || parent?.accommodation ? "on" : "off"}
                onChange={(event) => setAccommodation(event.target.value === "on")}
              >
                <option value="off">{t("Isključeno")}</option>
                <option value="on">{t("Omogućeno u ovoj kategoriji")}</option>
              </select>
            </label>
            <div>
              <button className="button button-ink" type="submit" disabled={!name.trim()}>
                <Icon name="plus" />
                {busy ? t("Spremanje…") : t("Dodaj kategoriju")}
              </button>
            </div>
          </fieldset>
        </form>
        {error && (
          <Note tone="error" icon="warning" role="alert">
            {t(error)}
          </Note>
        )}
        {notice && (
          <Note tone="ok" icon="check" role="status">
            {t(notice)}
          </Note>
        )}
        {uncertain && (
          <p className={kit.quiet}>
            {t("Osvježi listu i provjeri rezultat prije ponovnog unosa.")}
          </p>
        )}
      </section>
      <section className={styles.list} aria-labelledby="admin-category-list-heading">
        <div className={styles.listHead}>
          <h2 id="admin-category-list-heading">{t("Postojeće kategorije")}</h2>
          <button
            className="button button-small"
            type="button"
            disabled={busy || loading}
            onClick={() => void load()}
          >
            <Icon name="refresh" />
            {t("Osvježi")}
          </button>
        </div>
        {loading && (
          <>
            <span className={kit.sr} role="status">
              {t("Dohvaćanje kategorija…")}
            </span>
            <SkeletonRows count={4} />
          </>
        )}
        {items?.length === 0 && (
          <Empty
            icon="sliders"
            heading="h3"
            title={t("Još nema kategorija.")}
            text={t("Počni dodavanjem glavne kategorije.")}
          />
        )}
        {counts && roots.length > 0 && (
          <p className={`${kit.quiet} ${styles.countNote}`}>
            {t(
              "Broj djelatnosti je koliko objavljenih djelatnosti javna pretraga nađe u kategoriji.",
            )}
          </p>
        )}
        {roots.length > 0 && (
          <ul className={styles.rows}>
            {roots.map((root) => {
              const children = (items ?? [])
                .filter((item) => item.parentId === root.id)
                .sort((a, b) => a.name.localeCompare(b.name, "bs"));
              return (
                <li key={root.id}>
                  <span className={styles.mark} aria-hidden="true">
                    <Icon name="sliders" />
                  </span>
                  <div className={styles.text}>
                    <h3>{t(root.name)}</h3>
                    {counts && (
                      <span className={kit.quiet}>
                        {t(
                          bosnianForm(
                            counts.get(root.id) ?? 0,
                            msg("{count} djelatnost"),
                            msg("{count} djelatnosti"),
                            msg("{count} djelatnosti"),
                          ),
                          { count: counts.get(root.id) ?? 0 },
                        )}
                      </span>
                    )}
                    {(root.vehicleRental || root.accommodation) && (
                      <span className={styles.flags}>
                        {root.vehicleRental && <Chip icon="car">{t("Najam vozila")}</Chip>}
                        {root.accommodation && <Chip icon="bed">{t("Sobe i apartmani")}</Chip>}
                      </span>
                    )}
                    {children.length ? (
                      <ul className={styles.chips} aria-label={t("Potkategorije")}>
                        {children.map((child) => (
                          <li key={child.id}>{t(child.name)}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className={kit.quiet}>{t("Bez potkategorija")}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
