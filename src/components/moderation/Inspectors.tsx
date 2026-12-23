"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import {
  type AdminAccountPage,
  adminAccountPath,
  adminAccountQuery,
  readAdminAccountPage,
} from "../../lib/admin-accounts";
import { adminActorRequest, responseData } from "../../lib/admin-responses";
import {
  createModerationAdminApi,
  type InspectorAccount,
  type InspectorEntry,
  inspectorPath,
  moderationLimits,
  moderationPaths,
} from "../../lib/moderation";
import { withRequestTimeout } from "../../lib/timeout-signal";
import { AdminScreen } from "../admin/AdminScreen";
import { caseStyles } from "../admin/CaseCard";
import { ConfirmButton } from "../ConfirmButton";
import { phX } from "../ph-icons";
import { PanelItem, PanelLight, PanelList, PanelSection, Ph, panel } from "../ui/Panel";
import { Switch } from "../ui/Switch";
import { moderationErrorText } from "./errors";

/**
 * Every request of these screens gives up after 15 s: a save that hangs ends as a failure that
 * can be sent again (marking with the same cities is the same request), never as endless
 * "Čuvam…".
 */
const requestTimeoutMs = 15_000;
const api = createModerationAdminApi();
const note =
  "Oznaku Inspektor dodjeljuje samo administracija. Inspektor ne vidi ko je poslao prijavu i ne daje opomene.";

/**
 * "Inspektori": every account marked "Inspektor" with its areas, and a search among approved
 * accounts to mark a new one. An inspector who cannot take a task now (the account was
 * suspended, for example) is shown as such.
 */
export function InspectorList({
  inspectors,
  operatorId,
}: {
  inspectors: InspectorEntry[];
  operatorId: string;
}) {
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<AdminAccountPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !search.trim()) return;
    setBusy(true);
    setError("");
    try {
      const query = adminAccountQuery("approved", 1, search.slice(0, 80));
      const response = await adminActorRequest(operatorId)(adminAccountPath(query));
      setFound(readAdminAccountPage(await responseData(response), query));
    } catch {
      setError("Pretraga nije uspjela. Pokušaj ponovo.");
    } finally {
      setBusy(false);
    }
  }
  const marked = new Set(inspectors.map((inspector) => inspector.id));
  const people = found?.accounts.filter((account) => account.role === "member") ?? [];
  return (
    <AdminScreen design="inspectors">
      <div className={panel.columns}>
        <div>
          <PanelList>
            {inspectors.map((inspector) => (
              <PanelItem
                key={inspector.id}
                title={<bdi>{inspector.name}</bdi>}
                sub={<bdi>{inspector.areas.join(", ")}</bdi>}
                end={!inspector.active && <PanelLight tone="warn">Ne prima zadatke</PanelLight>}
                href={inspectorPath(inspector.id)}
              />
            ))}
            {!inspectors.length && <p className={panel.empty}>Još nema inspektora.</p>}
          </PanelList>
          <p className={panel.note}>{note}</p>
        </div>
        <PanelSection title="Dodaj inspektora">
          <form className={caseStyles.form} onSubmit={(event) => void find(event)}>
            <label className={panel.field}>
              <span>Ime ili email odobrenog naloga</span>
              <input
                className={panel.input}
                type="search"
                maxLength={80}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <div className={caseStyles.actions}>
              <button type="submit" className={panel.quiet} disabled={busy || !search.trim()}>
                {busy ? "Tražim…" : "Traži"}
              </button>
            </div>
          </form>
          {error && (
            <p className={panel.error} role="alert">
              {error}
            </p>
          )}
          {found && (
            <PanelList>
              {people.map((account) => (
                <PanelItem
                  key={account.id}
                  title={<bdi>{account.name}</bdi>}
                  sub={account.email}
                  end={marked.has(account.id) && "Inspektor"}
                  href={inspectorPath(account.id)}
                />
              ))}
              {!people.length && <p className={panel.empty}>Nema takvog naloga.</p>}
            </PanelList>
          )}
        </PanelSection>
      </div>
    </AdminScreen>
  );
}

/**
 * One account's mark: the role "Inspektor" as a switch, and the cities or areas the inspector
 * covers (one to ten). Removing the mark calls off the open tasks
 * and puts their reports back in the queue.
 */
export function InspectorEditor({ account }: { account: InspectorAccount }) {
  const router = useRouter();
  const [on, setOn] = useState(account.marked);
  const [areas, setAreas] = useState<string[]>(account.areas);
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // The last save failed: the main button offers the same save again.
  const [saveFailed, setSaveFailed] = useState(false);
  const [min, max] = moderationLimits.area;
  function addCity() {
    const value = city.trim().replace(/\s+/g, " ");
    const length = Array.from(value).length;
    if (length < min || length > max) {
      setError("Grad ima od 2 do 60 slova.");
      return;
    }
    if (areas.some((area) => area.toLocaleLowerCase("bs") === value.toLocaleLowerCase("bs"))) {
      setCity("");
      return;
    }
    if (areas.length >= moderationLimits.areas[1]) {
      setError("Najviše 10 gradova.");
      return;
    }
    setAreas([...areas, value]);
    setCity("");
    setError("");
  }
  async function save() {
    if (busy) return;
    if (!areas.length) {
      setError("Dodaj barem jedan grad.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setSaveFailed(false);
    try {
      await withRequestTimeout(requestTimeoutMs, (signal) =>
        api.markInspector(account.id, areas, account.operatorId, signal),
      );
      setNotice("Sačuvano.");
      router.refresh();
    } catch (failure) {
      setError(moderationErrorText(failure));
      setSaveFailed(true);
    } finally {
      setBusy(false);
    }
  }
  async function unmark() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await withRequestTimeout(requestTimeoutMs, (signal) =>
        api.unmarkInspector(account.id, account.operatorId, signal),
      );
      setOn(false);
      setNotice("Oznaka Inspektor je uklonjena.");
      router.refresh();
    } catch (failure) {
      setError(moderationErrorText(failure));
    } finally {
      setBusy(false);
    }
  }
  const canMark = account.eligible || account.marked;
  return (
    <AdminScreen
      title={account.name}
      // "Volonter" is what an inspector is; anyone else is an ordinary member.
      lead={account.marked ? ["Volonter", ...account.areas].join(" · ") : "Član"}
      back={{ href: moderationPaths.inspectors, label: "Inspektori" }}
      design="inspector"
    >
      {notice && (
        <p className={panel.done} role="status">
          {notice}
        </p>
      )}
      {!canMark && (
        <p className={panel.error} role="alert">
          Inspektor može biti samo odobren lični nalog s potvrđenim emailom.
        </p>
      )}
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      <PanelList>
        <PanelItem
          title="Inspektor"
          sub="Prima zadatke i šalje nalaze"
          end={
            account.marked && on ? (
              <ConfirmButton
                className={`${panel.quiet} ${panel.small}`}
                title="Ukloni oznaku Inspektor"
                description="Otvoreni zadaci se otkazuju, a prijave vraćaju u red."
                confirmLabel="Ukloni oznaku"
                disabled={busy}
                onConfirm={() => void unmark()}
              >
                Ukloni
              </ConfirmButton>
            ) : (
              <Switch checked={on} disabled={busy || !canMark} label="Inspektor" onChange={setOn} />
            )
          }
        />
      </PanelList>
      {on && canMark && (
        <PanelSection title="Područje">
          {areas.length > 0 ? (
            <div className={panel.chips}>
              {areas.map((area) => (
                <button
                  key={area}
                  type="button"
                  aria-label={`Ukloni ${area}`}
                  onClick={() => setAreas(areas.filter((item) => item !== area))}
                >
                  <bdi>{area}</bdi>
                  <Ph icon={phX} size={14} />
                </button>
              ))}
            </div>
          ) : (
            <p className={panel.note}>Još nema gradova.</p>
          )}
          <form
            className={caseStyles.form}
            onSubmit={(event) => {
              event.preventDefault();
              addCity();
            }}
          >
            <label className={panel.field}>
              <span>Grad</span>
              <input
                className={panel.input}
                type="text"
                maxLength={max}
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </label>
            <div className={caseStyles.actions}>
              <button
                type="button"
                className={panel.main}
                disabled={busy}
                onClick={() => void save()}
              >
                {busy
                  ? "Čuvam…"
                  : saveFailed
                    ? "Pokušaj ponovo"
                    : account.marked
                      ? "Sačuvaj"
                      : "Označi kao inspektora"}
              </button>
              <button type="submit" className={panel.quiet} disabled={!city.trim()}>
                Dodaj grad
              </button>
            </div>
          </form>
        </PanelSection>
      )}
      <p className={panel.note}>{note}</p>
    </AdminScreen>
  );
}
