"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import {
  type AdminAccountPage,
  adminAccountPath,
  adminAccountQuery,
  readAdminAccountPage,
} from "../../lib/admin-accounts";
import { adminSectionPath } from "../../lib/admin-navigation";
import { adminActorRequest, responseData } from "../../lib/admin-responses";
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
import table from "../admin/admin-table.module.css";
import investor from "../admin/investor-applications.module.css";
import { ConfirmButton } from "../ConfirmButton";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Row, RowGroup, RowPill, rowStyles, ScreenBar } from "../ui/Rows";
import { Switch } from "../ui/Switch";
import { moderationErrorText } from "./errors";
import styles from "./moderation.module.css";

/**
 * Every request of these screens gives up after 15 s: a save that hangs ends as a failure that
 * can be sent again (marking with the same cities is the same request), never as endless
 * "Čuvam…".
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
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="inspectors">
      <ScreenBar
        title={t("Inspektori")}
        backHref={adminSectionPath("rules")}
        backLabel={t("Prijave i pravila")}
      />
      {/* As drawn on "Računar": the inspectors in one table, each opening its own screen. */}
      <ul className={`${table.box} ${table.inset}`} aria-label={t("Inspektori")}>
        <li className={`${table.tr} ${table.th}`} aria-hidden="true">
          <span className={table.c}>{t("Inspektor")}</span>
          <span className={table.c}>{t("Područje")}</span>
          <span className={table.end} />
        </li>
        {inspectors.length ? (
          inspectors.map((inspector) => (
            <li key={inspector.id} className={table.tr}>
              <span className={table.c}>
                <b dir="auto">{inspector.name}</b>
                <small>{t("Volonter")}</small>
              </span>
              <span className={table.c} dir="auto">
                {inspector.areas.join(", ")}
              </span>
              <span className={table.end}>
                {!inspector.active && (
                  <span className={table.chip} data-tone="quiet">
                    {t("Ne prima zadatke")}
                  </span>
                )}
                <Link
                  className={styles.button}
                  href={inspectorPath(inspector.id)}
                  aria-label={`${t("Otvori")}: ${inspector.name}`}
                >
                  {t("Otvori")}
                </Link>
              </span>
            </li>
          ))
        ) : (
          <li className={table.empty}>{t("Još nema inspektora.")}</li>
        )}
      </ul>
      <form className={styles.form} onSubmit={(event) => void find(event)}>
        <div className={styles.field}>
          <label htmlFor="inspector-search">{t("Dodaj inspektora")}</label>
          <input
            id="inspector-search"
            type="search"
            maxLength={80}
            value={search}
            placeholder={t("Ime ili email odobrenog naloga")}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <button type="submit" className={styles.button} disabled={busy || !search.trim()}>
          <Icon name="search" aria-hidden="true" /> {t("Traži")}
        </button>
        {error && (
          <p className={styles.alert} role="alert">
            {t(error)}
          </p>
        )}
      </form>
      {found && (
        <RowGroup title={t("Odobreni nalozi")}>
          {found.accounts.length ? (
            found.accounts
              .filter((account) => account.role === "member")
              .map((account) => (
                <Row
                  key={account.id}
                  icon="user"
                  title={<span dir="auto">{account.name}</span>}
                  sub={<span dir="ltr">{account.email}</span>}
                  end={
                    marked.has(account.id) ? (
                      <RowPill kind="ok">{t("Inspektor")}</RowPill>
                    ) : undefined
                  }
                  href={inspectorPath(account.id)}
                />
              ))
          ) : (
            <Row title={t("Nema takvog naloga.")} />
          )}
        </RowGroup>
      )}
      <p className={styles.note}>{t(note)}</p>
    </main>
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
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="inspector">
      <ScreenBar
        title={t("Nalog")}
        backHref={moderationPaths.inspectors}
        backLabel={t("Inspektori")}
      />
      <div className={styles.who}>
        <span className={styles.avatar} aria-hidden="true">
          {account.initials}
        </span>
        <div>
          <strong dir="auto">{account.name}</strong>
          <span>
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
        <p className={investor.notice} role="status">
          {t(notice)}
        </p>
      )}
      {!canMark && (
        <p className={investor.notice} data-bad="" role="alert">
          {t("Inspektor može biti samo odobren lični nalog s potvrđenim emailom.")}
        </p>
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
              ? t("Čuvam…")
              : saveFailed
                ? t("Pokušaj ponovo")
                : account.marked
                  ? t("Sačuvaj")
                  : t("Označi kao inspektora")}
          </button>
        </div>
      )}
      <p className={styles.note}>{t(note)}</p>
    </main>
  );
}
