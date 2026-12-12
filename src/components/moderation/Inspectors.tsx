"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import {
  type AdminAccountPage,
  adminAccountPath,
  adminAccountQuery,
  readAdminAccountPage,
} from "../../lib/admin-accounts";
import { msg } from "../../lib/i18n/translate";
import {
  createModerationAdminApi,
  type InspectorAccount,
  type InspectorEntry,
  inspectorPath,
  moderationLimits,
  moderationPaths,
} from "../../lib/moderation";
import { withRequestTimeout } from "../../lib/timeout-signal";
import {
  AdminScreen,
  AdminTable,
  Avatar,
  Empty,
  kit,
  Note,
  SearchField,
  State,
  Who,
} from "../admin/AdminKit";
import { adminActorRequest, responseData } from "../admin/responses";
import { ConfirmButton } from "../ConfirmButton";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Row, RowGroup } from "../ui/Rows";
import { Switch } from "../ui/Switch";
import { moderationErrorText } from "./errors";
import look from "./inspectors.module.css";
import styles from "./moderation.module.css";

/**
 * Every request of these screens gives up after 15 s: a save that hangs ends as a failure that
 * can be sent again (marking with the same cities is the same request), never as endless
 * "Spremanje…".
 */
const requestTimeoutMs = 15_000;
const api = createModerationAdminApi();
const note = msg(
  "Oznaku Inspektor dodjeljuje samo administracija. Inspektor ne vidi ko je poslao prijavu i ne daje opomene.",
);

/**
 * Screen 7, the list: every account marked "Inspektor" with its areas, and a search among
 * approved accounts to mark a new one. An inspector who cannot take a task now (the account was
 * suspended, for example) is shown as such.
 */
export function InspectorList({
  inspectors,
  operatorId,
}: {
  inspectors: InspectorEntry[];
  operatorId: string;
}) {
  const t = useT();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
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
      setError(msg("Pretraga nije uspjela. Pokušaj ponovo."));
    } finally {
      setBusy(false);
    }
  }
  const marked = new Set(inspectors.map((inspector) => inspector.id));
  const people = found?.accounts.filter((account) => account.role === "member") ?? [];
  return (
    <AdminScreen
      title={t("Inspektori")}
      backHref="/administracija"
      backLabel={t("Nazad")}
      design="inspectors"
    >
      <div className={kit.toolbar}>
        <p className={kit.quiet}>{t(note)}</p>
        <div className={kit.toolbarEnd}>
          <button
            type="button"
            className="button"
            aria-expanded={adding}
            aria-controls="inspektor-dodaj"
            onClick={() => setAdding(!adding)}
          >
            <Icon name={adding ? "close" : "plus"} />
            {t("Dodaj inspektora")}
          </button>
        </div>
      </div>
      {adding && (
        <section
          id="inspektor-dodaj"
          className={`${kit.card} ${kit.cardInner} ${look.add}`}
          aria-labelledby="inspektor-dodaj-naslov"
        >
          <h2 id="inspektor-dodaj-naslov" className={look.addTitle}>
            {t("Dodaj inspektora")}
          </h2>
          <form className={look.addForm} onSubmit={(event) => void find(event)}>
            <SearchField
              label={t("Ime ili email odobrenog naloga")}
              value={search}
              maxLength={80}
              onChange={setSearch}
            />
            <button
              type="submit"
              className="button button-primary"
              disabled={busy || !search.trim()}
              aria-busy={busy}
            >
              {t("Traži")}
            </button>
          </form>
          {error && (
            <div className={look.gap}>
              <Note tone="error" icon="warning" role="alert">
                {t(error)}
              </Note>
            </div>
          )}
          {found && (
            <div className={look.gap}>
              {people.length ? (
                <AdminTable
                  label={t("Odobreni nalozi")}
                  columns={[{ label: t("Nalog") }, { label: t("Uloga") }]}
                  onOpen={(id) => router.push(inspectorPath(id))}
                  rows={people.map((account) => ({
                    key: account.id,
                    name: account.name,
                    first: (
                      <Who
                        name={account.name}
                        sub={<span dir="ltr">{account.email}</span>}
                        href={inspectorPath(account.id)}
                      />
                    ),
                    cells: [
                      [
                        marked.has(account.id) ? (
                          <State key="r" tone="ok">
                            {t("Inspektor")}
                          </State>
                        ) : (
                          <span key="r" className={kit.quiet}>
                            {t("Član")}
                          </span>
                        ),
                        t("Uloga"),
                      ],
                    ],
                  }))}
                />
              ) : (
                <Empty icon="search" heading="h3" title={t("Nema takvog naloga.")} />
              )}
            </div>
          )}
        </section>
      )}
      {inspectors.length ? (
        <AdminTable
          label={t("Inspektori")}
          columns={[
            { label: t("Inspektor") },
            { label: t("Područje") },
            { label: t("Prima zadatke") },
          ]}
          onOpen={(id) => router.push(inspectorPath(id))}
          rows={inspectors.map((inspector) => ({
            key: inspector.id,
            name: inspector.name,
            first: (
              <Who name={inspector.name} sub={t("Volonter")} href={inspectorPath(inspector.id)} />
            ),
            cells: [
              [
                <bdi key="a">{inspector.areas.length ? inspector.areas.join(", ") : "—"}</bdi>,
                t("Područje"),
              ],
              [
                <State key="s" tone={inspector.active ? "ok" : undefined}>
                  {inspector.active ? t("Prima") : t("Ne prima zadatke")}
                </State>,
                t("Prima zadatke"),
              ],
            ],
          }))}
        />
      ) : (
        <Empty
          icon="shield"
          title={t("Još nema inspektora.")}
          text={t("Inspektora dodaješ iz odobrenih naloga i upisuješ gradove koje pokriva.")}
        />
      )}
    </AdminScreen>
  );
}

/**
 * Screen 7 for one account, as drawn: the person, the role "Inspektor" as a switch, and the
 * cities or areas the inspector covers (one to ten). Removing the mark calls off the open tasks
 * and puts their reports back in the queue.
 */
export function InspectorEditor({ account }: { account: InspectorAccount }) {
  const t = useT();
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
      setError(msg("Grad ima od 2 do 60 slova."));
      return;
    }
    if (areas.some((area) => area.toLocaleLowerCase("bs") === value.toLocaleLowerCase("bs"))) {
      setCity("");
      return;
    }
    if (areas.length >= moderationLimits.areas[1]) {
      setError(msg("Najviše 10 gradova."));
      return;
    }
    setAreas([...areas, value]);
    setCity("");
    setError("");
  }
  async function save() {
    if (busy) return;
    if (!areas.length) {
      setError(msg("Dodaj barem jedan grad."));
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
      setNotice(msg("Sačuvano."));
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
      setNotice(msg("Oznaka Inspektor je uklonjena."));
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
      title={t("Nalog")}
      backHref={moderationPaths.inspectors}
      backLabel={t("Nazad")}
      design="inspector"
      detail
    >
      <div className={`${kit.who} ${kit.person} ${look.head}`}>
        <Avatar name={account.name} size={64} />
        <div className={kit.whoText}>
          <h2>
            <bdi>{account.name}</bdi>
          </h2>
          <span className={kit.panelSub}>
            {/* "Volonter" is what an inspector is; anyone else is an ordinary member. */}
            {account.marked ? t("Volonter") : t("Član")}
            {account.marked && account.areas.length > 0 && (
              <>
                {" · "}
                <bdi>{account.areas.join(", ")}</bdi>
              </>
            )}
          </span>
        </div>
      </div>
      {notice && (
        <div className={look.gap}>
          <Note tone="ok" icon="check" role="status">
            {t(notice)}
          </Note>
        </div>
      )}
      {!canMark && (
        <div className={look.gap}>
          <Note tone="error" icon="warning" role="alert">
            {t("Inspektor može biti samo odobren lični nalog s potvrđenim emailom.")}
          </Note>
        </div>
      )}
      <RowGroup title={t("Uloga")}>
        <Row
          icon="shield"
          title={t("Inspektor")}
          sub={t("Prima zadatke i šalje nalaze")}
          end={
            account.marked && on ? (
              <ConfirmButton
                className={styles.button}
                title={t("Ukloni oznaku Inspektor")}
                description={t("Otvoreni zadaci se otkazuju, a prijave vraćaju u red.")}
                confirmLabel={t("Ukloni oznaku")}
                disabled={busy}
                onConfirm={() => void unmark()}
              >
                {t("Ukloni")}
              </ConfirmButton>
            ) : (
              <Switch
                checked={on}
                disabled={busy || !canMark}
                label={t("Inspektor")}
                onChange={setOn}
              />
            )
          }
        />
      </RowGroup>
      {on && canMark && (
        <div className={styles.form}>
          <fieldset className={styles.field}>
            <legend>{t("Područje")}</legend>
            {areas.length === 0 && <p className={styles.fieldEmpty}>{t("Još nema gradova.")}</p>}
            {areas.length > 0 && (
              <div className={styles.chips}>
                {areas.map((area) => (
                  <button
                    key={area}
                    type="button"
                    aria-pressed="true"
                    aria-label={t("Ukloni {city}", { city: area })}
                    onClick={() => setAreas(areas.filter((item) => item !== area))}
                  >
                    <bdi>{area}</bdi>
                    <Icon name="close" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </fieldset>
          <div className={styles.field}>
            <label htmlFor="inspector-city">{t("Grad")}</label>
            <input
              id="inspector-city"
              type="text"
              maxLength={max}
              value={city}
              onChange={(event) => setCity(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addCity();
                }
              }}
            />
          </div>
          <button type="button" className={styles.button} disabled={!city.trim()} onClick={addCity}>
            <Icon name="plus" aria-hidden="true" /> {t("Dodaj grad")}
          </button>
          {error && (
            <p className={styles.alert} role="alert">
              {t(error)}
            </p>
          )}
          <button
            type="button"
            className={`${styles.button} ${styles.wide}`}
            data-kind="main"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy
              ? t("Spremanje…")
              : saveFailed
                ? t("Pokušaj ponovo")
                : account.marked
                  ? t("Sačuvaj")
                  : t("Označi kao inspektora")}
          </button>
        </div>
      )}
      <p className={styles.note}>{t(note)}</p>
    </AdminScreen>
  );
}
