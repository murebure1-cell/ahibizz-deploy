"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { type ImportStorage, importActor } from "../../lib/business-import";
import {
  browserLocationBatchLock,
  type LocationBatch,
  type LocationBatchApi,
  type LocationBatchJournal,
  type LocationBatchPreview,
  loadLocationBatchJournal,
  locationBatchClient,
  parseLocationBatch,
  previewLocationBatch,
  retireLocationBatch,
  runLocationBatch,
} from "../../lib/business-location-batch";
import { accountDate } from "../../lib/display-date";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { AdminScreen, AdminTable, Note, State } from "./AdminKit";
import kit from "./kit.module.css";
import { AdminRequestError } from "./responses";
import steps from "./steps.module.css";

function errorText(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "INVALID_FILE") return msg("Izaberi ispravnu datoteku s pregledanim lokacijama.");
  if (code === "DIFFERENT_BATCH")
    return msg("Za nastavak izaberi istu datoteku kao pri prvom pokretanju.");
  if (code === "BUSINESS_CHANGED")
    return msg("Naziv, adresa, vlasništvo ili lokacija su promijenjeni. Postupak je zaustavljen.");
  if (code === "STORAGE_UNAVAILABLE" || code === "INVALID_JOURNAL")
    return msg("Napredak se ne može sigurno sačuvati. Postupak je zaustavljen.");
  if (code === "BATCH_RUNNING")
    return msg("Postavljanje lokacija je već otvoreno u drugoj kartici.");
  if (code === "LOCK_UNAVAILABLE")
    return msg("Za sigurno postavljanje otvori ovu stranicu u novijem Edgeu ili Chromeu.");
  return msg(
    "Odgovor nije potvrđen. Ponovo provjeri istu datoteku; izmjena se neće automatski ponoviti.",
  );
}
/** Reviewed file data only. All real requests use the existing actor-bound same-origin directory API. */
export function BusinessLocationBatch({
  expectedAccountId,
  apiFactory = locationBatchClient,
  storage: suppliedStorage,
  lock = browserLocationBatchLock,
}: {
  expectedAccountId: string;
  apiFactory?: (actor: string, signal: AbortSignal) => LocationBatchApi;
  storage?: ImportStorage;
  lock?: typeof browserLocationBatchLock;
}) {
  const t = useT();
  const [batch, setBatch] = useState<LocationBatch | null>(null);
  const [preview, setPreview] = useState<LocationBatchPreview[] | null>(null);
  const [journal, setJournal] = useState<LocationBatchJournal | null>(null);
  const [busy, setBusy] = useState(false),
    [denied, setDenied] = useState(false),
    [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null),
    generation = useRef(0),
    running = useRef(false),
    input = useRef<HTMLInputElement>(null);
  const api = useRef(apiFactory);
  api.current = apiFactory;
  const storage = () => {
    try {
      return suppliedStorage ?? window.localStorage;
    } catch {
      throw new Error("STORAGE_UNAVAILABLE");
    }
  };
  const clearDenied = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    setBatch(null);
    setPreview(null);
    setJournal(null);
    setBusy(false);
    setDenied(true);
    setError(msg("Prijava ili administratorski pristup više nisu dostupni."));
    if (input.current) input.current.value = "";
  }, []);
  function report(error: unknown) {
    if (
      (error instanceof Error && error.message === "ACTOR_CHANGED") ||
      (error instanceof AdminRequestError && [401, 403].includes(error.status))
    )
      clearDenied();
    else setError(errorText(error));
  }
  useEffect(() => {
    let focused: AbortController | null = null;
    const check = () => {
      focused?.abort();
      const local = new AbortController();
      focused = local;
      void api
        .current(expectedAccountId, local.signal)
        .account()
        .then((account) => {
          if (!local.signal.aborted && !importActor(account, expectedAccountId)) clearDenied();
        })
        .catch((error) => {
          if (
            !local.signal.aborted &&
            error instanceof AdminRequestError &&
            [401, 403].includes(error.status)
          )
            clearDenied();
        });
    };
    window.addEventListener("focus", check);
    return () => {
      generation.current++;
      controller.current?.abort();
      focused?.abort();
      window.removeEventListener("focus", check);
    };
  }, [expectedAccountId, clearDenied]);
  async function select(file: File | undefined) {
    if (running.current) return;
    controller.current?.abort();
    const local = new AbortController();
    controller.current = local;
    const id = ++generation.current;
    setBatch(null);
    setPreview(null);
    setJournal(null);
    setError("");
    setDenied(false);
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 65536) throw new Error("INVALID_FILE");
      const next = await parseLocationBatch(new Uint8Array(await file.arrayBuffer()));
      if (local.signal.aborted || id !== generation.current) return;
      const saved = loadLocationBatchJournal(storage(), expectedAccountId, next);
      const checked = await previewLocationBatch({
        api: api.current(expectedAccountId, local.signal),
        actor: expectedAccountId,
        batch: next,
        journal: saved,
        signal: local.signal,
      });
      if (local.signal.aborted || id !== generation.current) return;
      setBatch(next);
      setJournal(saved);
      setPreview(checked);
    } catch (error) {
      if (!local.signal.aborted && id === generation.current) report(error);
    } finally {
      if (id === generation.current) setBusy(false);
    }
  }
  async function apply() {
    if (!batch || !preview || busy || denied || running.current) return;
    const local = controller.current,
      id = generation.current;
    if (!local || local.signal.aborted) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await lock(expectedAccountId, local.signal, async () => {
        const checked = await runLocationBatch({
          api: api.current(expectedAccountId, local.signal),
          actor: expectedAccountId,
          batch,
          storage: storage(),
          signal: local.signal,
          onProgress: (value) => {
            if (!local.signal.aborted && id === generation.current) setJournal(value);
          },
        });
        if (!local.signal.aborted && id === generation.current) setJournal(checked);
      });
    } catch (error) {
      if (!local.signal.aborted && id === generation.current) report(error);
    } finally {
      running.current = false;
      if (id === generation.current) setBusy(false);
    }
  }
  const completed = journal?.done.length ?? 0,
    finished = !!batch && completed === batch.records.length;
  async function newBatch() {
    if (!batch || !finished || busy || denied || running.current) return;
    const local = controller.current;
    if (!local || local.signal.aborted) return;
    running.current = true;
    setBusy(true);
    try {
      await lock(expectedAccountId, local.signal, async () => {
        if (
          !importActor(
            await api.current(expectedAccountId, local.signal).account(),
            expectedAccountId,
          )
        )
          throw new Error("ACTOR_CHANGED");
        if (local.signal.aborted) return;
        retireLocationBatch(storage(), expectedAccountId, batch);
        generation.current++;
        setBatch(null);
        setJournal(null);
        setPreview(null);
        if (input.current) input.current.value = "";
      });
    } catch (error) {
      if (!local.signal.aborted) report(error);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const count = batch?.records.length ?? 0;
  return (
    <AdminScreen title={t("Lokacije djelatnosti")}>
      <Note>{t("Izvor potvrđuje adresu zgrade, ne poslovanje ili vlasništvo djelatnosti.")}</Note>
      <section className={`${steps.card} ${kit.spaced}`} aria-labelledby="lokacije-datoteka">
        <div className={steps.cardHead}>
          <h2 id="lokacije-datoteka">{t("Lokacije bez tačke")}</h2>
        </div>
        <p className={kit.quiet}>
          {t("Tačke zgrada prema adresama. Prije postavljanja provjeri svaku lokaciju.")}
        </p>
        <label className={steps.file} htmlFor="location-batch-file">
          <Icon name="doc" />
          <div>
            <b>{t("Pregledane lokacije")}</b>
            <small>
              {batch
                ? t("{n} adresa", { n: count })
                : t("Izaberi JSON datoteku s pregledanim lokacijama.")}
            </small>
          </div>
          <input
            ref={input}
            id="location-batch-file"
            type="file"
            accept="application/json,.json"
            disabled={busy || denied}
            onChange={(event) => void select(event.target.files?.[0])}
          />
          <span className={kit.textLink}>{batch ? t("Izaberi drugu") : t("Izaberi datoteku")}</span>
        </label>
        {error && (
          <Note tone="error" icon="warning" role="alert">
            {t(error)}
          </Note>
        )}
        {denied && (
          <Link className={kit.textLink} href="/prijava?nastavi=%2Fadministracija%2Flokacije">
            {t("Na prijavu")}
          </Link>
        )}
        {busy && (
          <p className={kit.quiet} role="status">
            {t("Provjera lokacija…")}
          </p>
        )}
      </section>
      {batch && preview && (
        <section className={kit.spaced} aria-label={t("Lokacije")}>
          <div className={steps.tiles}>
            <div>
              <strong>{count}</strong>
              <span>{t("Pregledane adrese")}</span>
            </div>
            <div>
              <strong>{completed}</strong>
              <span>{t("Postavljene lokacije")}</span>
            </div>
          </div>
          <div className={kit.spaced}>
            <AdminTable
              label={t("Lokacije")}
              columns={[
                { label: t("Djelatnost") },
                { label: t("Adresa") },
                { label: t("Tačka i izvor") },
                { label: t("Stanje") },
              ]}
              rows={batch.records.map((row) => ({
                key: row.id,
                name: row.title,
                first: <b dir="auto">{row.title}</b>,
                cells: [
                  [
                    <span key="a" dir="auto">
                      {row.addressLine}
                      <br />
                      {row.city}, {row.countryCode}
                    </span>,
                    t("Adresa"),
                  ],
                  [
                    <span key="p">
                      <span dir="ltr">
                        {row.proposed.latitude}, {row.proposed.longitude}
                      </span>
                      <br />
                      <span className={kit.quiet}>
                        OSM {row.provenance.osmType}:{row.provenance.osmId} ·{" "}
                        {accountDate(row.provenance.checkedUtc)}
                      </span>
                    </span>,
                    t("Tačka i izvor"),
                  ],
                  [
                    journal?.done.some((r) => r.id === row.id) ? (
                      <State key="s" tone="ok">
                        {t("Postavljeno")}
                      </State>
                    ) : journal?.pending?.id === row.id ? (
                      <State key="s" tone="error">
                        {t("Odgovor čeka provjeru")}
                      </State>
                    ) : (
                      <State key="s" tone="wait">
                        {t("Spremno")}
                      </State>
                    ),
                    t("Stanje"),
                  ],
                ],
              }))}
            />
          </div>
          <div className={`${kit.toolbar} ${steps.actions}`}>
            <p className={kit.quiet}>
              {t("Ne šalje se nijedan email i ne dodjeljuje nijedna oznaka.")}
            </p>
            <div className={kit.toolbarEnd}>
              {finished && (
                <button
                  type="button"
                  className="button"
                  disabled={busy || denied}
                  onClick={() => void newBatch()}
                >
                  {t("Nova provjera")}
                </button>
              )}
              <button
                type="button"
                className="button button-ink"
                onClick={() => void apply()}
                disabled={busy || denied || finished}
              >
                {finished
                  ? t("Lokacije su postavljene")
                  : journal?.pending
                    ? t("Provjeri napredak i nastavi")
                    : t(
                        bosnianForm(
                          count,
                          msg("Postavi {n} lokaciju"),
                          msg("Postavi {n} lokacije"),
                          msg("Postavi {n} lokacija"),
                        ),
                        { n: count },
                      )}
              </button>
            </div>
          </div>
        </section>
      )}
    </AdminScreen>
  );
}
