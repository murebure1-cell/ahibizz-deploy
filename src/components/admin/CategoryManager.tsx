"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AdminRequest,
  AdminRequestError,
  accountProfile,
  adminAccessDenied,
  adminActorRequest,
  browserAdminRequest,
  category,
  categoryList,
  categorySlug,
  errorMessage,
  responseData,
} from "../../lib/admin-responses";
import type { DirectoryCategory } from "../../server/directory/types";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { PanelItem, PanelList, PanelSection, panel } from "../ui/Panel";

type Props = { expectedAccountId?: string; request?: AdminRequest };
export function CategoryManager(props: Props) {
  return <CategoryWorkspace key={props.expectedAccountId ?? "unavailable"} {...props} />;
}
function CategoryWorkspace({ expectedAccountId, request: transport = browserAdminRequest }: Props) {
  const api = useMemo(
    () => adminActorRequest(expectedAccountId, transport),
    [expectedAccountId, transport],
  );
  const currentApi = useRef(api);
  currentApi.current = api;
  const [items, setItems] = useState<DirectoryCategory[] | null>(null);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [vehicleRental, setVehicleRental] = useState(false);
  const [accommodation, setAccommodation] = useState(false);
  const [booking, setBooking] = useState(false);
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
    setName("");
    setParentId("");
    setVehicleRental(false);
    setAccommodation(false);
    setBooking(false);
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
      setError("Provjeri naziv i glavnu kategoriju.");
      return;
    }
    const body = {
      name: value,
      slug: categorySlug(value, parent?.slug),
      ...(parent ? { parentId: parent.id } : {}),
      ...(vehicleRental && !parent?.vehicleRental ? { vehicleRental: true } : {}),
      ...(accommodation && !parent?.accommodation ? { accommodation: true } : {}),
      ...(booking && !parent?.booking ? { booking: true } : {}),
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
      setBooking(false);
      setNotice(parent ? "Podkategorija je dodana." : "Glavna kategorija je dodana.");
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

  const switches = [
    { label: "Najam vozila", field: "vehicleRental", on: vehicleRental, set: setVehicleRental },
    { label: "Sobe i apartmani", field: "accommodation", on: accommodation, set: setAccommodation },
    { label: "Rad po terminu", field: "booking", on: booking, set: setBooking },
  ] as const;

  return (
    <div className={panel.columns}>
      <PanelSection
        title="Postojeće kategorije"
        count={roots.length}
        end={
          <button
            className={panel.link}
            type="button"
            disabled={busy || loading}
            onClick={() => void load()}
          >
            Osvježi
          </button>
        }
      >
        {loading && <LoadingSkeleton label="Dohvaćanje kategorija…" />}
        {items?.length === 0 && (
          <p className={panel.empty}>Još nema kategorija. Počni dodavanjem glavne kategorije.</p>
        )}
        {roots.length > 0 && (
          <PanelList>
            {roots.map((root) => {
              const children = (items ?? [])
                .filter((item) => item.parentId === root.id)
                .map((item) => item.name)
                .sort((a, b) => a.localeCompare(b, "bs"));
              return (
                <PanelItem
                  key={root.id}
                  title={root.name}
                  sub={
                    children.length > 0 && (
                      <span className={panel.wrap}>{children.join(" · ")}</span>
                    )
                  }
                />
              );
            })}
          </PanelList>
        )}
      </PanelSection>
      <PanelSection title="Dodaj kategoriju">
        <form className={panel.card} onSubmit={save}>
          <p className={panel.lead}>Glavna kategorija i jedan nivo podkategorija.</p>
          <fieldset
            className={panel.fields}
            disabled={busy || loading || !items || uncertain}
            aria-label="Nova kategorija"
          >
            <label className={panel.field}>
              <span>Naziv</span>
              <input
                className={panel.input}
                name="name"
                required
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Npr. Ljepota i njega"
              />
            </label>
            <label className={panel.field}>
              <span>Pripada kategoriji</span>
              <select
                className={panel.input}
                value={parentId}
                onChange={(event) => setParentId(event.target.value)}
              >
                <option value="">Nova glavna kategorija</option>
                {roots.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            {switches.map(({ label, field, on, set }) => (
              <label key={field} className={panel.field}>
                <span>{label}</span>
                <select
                  className={panel.input}
                  disabled={parent?.[field]}
                  value={on || parent?.[field] ? "on" : "off"}
                  onChange={(event) => set(event.target.value === "on")}
                >
                  <option value="off">Isključeno</option>
                  <option value="on">Omogućeno u ovoj kategoriji</option>
                </select>
              </label>
            ))}
            <button className={panel.main} type="submit" disabled={!name.trim()}>
              {busy ? "Čuvam…" : "Dodaj kategoriju"}
            </button>
          </fieldset>
          {error && (
            <p className={panel.error} role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className={panel.done} role="status">
              {notice}
            </p>
          )}
          {uncertain && (
            <p className={panel.lead}>Osvježi listu i provjeri rezultat prije ponovnog unosa.</p>
          )}
        </form>
      </PanelSection>
    </div>
  );
}
