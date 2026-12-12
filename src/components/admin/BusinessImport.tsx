"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BusinessImportError,
  type ImportFile,
  type ImportJournal,
  type ImportStorage,
  importActor,
  importFail,
  importLimits,
  loadImportJournal,
  parseBusinessImport,
  retireCompletedImport,
} from "../../lib/business-import";
import { businessImportClient } from "../../lib/business-import-client";
import { browserImportLock, type ImportLock } from "../../lib/business-import-lock";
import {
  type ImportApi,
  type ImportPreview,
  previewBusinessImport,
  runBusinessImport,
} from "../../lib/business-import-runner";
import { msg } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { AdminScreen, AdminTable, Chip, kit, Note, State, type Tone } from "./AdminKit";
import { AdminRequestError } from "./responses";
import styles from "./steps.module.css";

function failureText(error: unknown): string {
  const code = error instanceof BusinessImportError ? error.code : "";
  if (code === "STORAGE_UNAVAILABLE")
    return msg("Preglednik ne može sačuvati napredak. Uvoz je zaustavljen.");
  if (code === "DIFFERENT_IMPORT")
    return msg("Za nastavak izaberi istu datoteku kao pri prvom pokretanju.");
  if (code === "PUBLISH_PENDING" || code === "CATEGORY_PENDING")
    return msg("Prethodni odgovor još nije potvrđen. Provjeri ponovo prije nastavka.");
  if (code === "IMPORT_RUNNING") return msg("Uvoz je već otvoren u drugoj kartici.");
  if (code === "LOCK_UNAVAILABLE")
    return msg("Za siguran uvoz otvori ovu stranicu u novijem Edgeu ili Chromeu.");
  if (
    ["BUSINESS_CHANGED", "BUSINESS_EXISTS", "CATEGORY_CONFLICT", "INVENTORY_CHANGED"].includes(code)
  )
    return msg("Podaci su u međuvremenu promijenjeni. Uvoz je zaustavljen radi provjere.");
  if (["INVALID_FILE", "INVALID_IMAGE", "DUPLICATE_RECORD", "FILE_TOO_LARGE"].includes(code))
    return msg("Datoteka nije ispravan pripremljeni uvoz javnih podataka.");
  if (code === "INVALID_JOURNAL")
    return msg("Sačuvani napredak nije ispravan. Potrebna je provjera prije nastavka.");
  return msg(
    "Odgovor nije potvrđen. Sačuvani napredak ostaje; provjeri i nastavi s istom datotekom.",
  );
}
/** A genuine same-origin approved-owner client. Optional dependencies are only for isolated UI fixtures. */
export function BusinessImport({
  expectedAccountId,
  apiFactory = businessImportClient,
  storage: suppliedStorage,
  lock = browserImportLock,
}: {
  expectedAccountId: string;
  apiFactory?: (actor: string, signal: AbortSignal) => ImportApi;
  storage?: ImportStorage;
  lock?: ImportLock;
}) {
  const t = useT();
  const [file, setFile] = useState<ImportFile | null>(null),
    [preview, setPreview] = useState<ImportPreview | null>(null),
    [journal, setJournal] = useState<ImportJournal | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [denied, setDenied] = useState(false),
    [selectedName, setSelectedName] = useState("");
  const input = useRef<HTMLInputElement>(null),
    controller = useRef<AbortController | null>(null),
    generation = useRef(0),
    running = useRef(false);
  const api = useRef(apiFactory);
  api.current = apiFactory;
  const storage = () => {
    try {
      return suppliedStorage ?? window.localStorage;
    } catch {
      return importFail("STORAGE_UNAVAILABLE");
    }
  };
  const clearDenied = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    setFile(null);
    setPreview(null);
    setJournal(null);
    setSelectedName("");
    setDenied(true);
    setError(msg("Prijava ili administratorski pristup više nisu dostupni."));
    setBusy(false);
    if (input.current) input.current.value = "";
  }, []);
  function report(error: unknown) {
    if (
      (error instanceof BusinessImportError && error.code === "ACTOR_CHANGED") ||
      (error instanceof AdminRequestError && [401, 403].includes(error.status))
    )
      clearDenied();
    else setError(failureText(error));
  }
  useEffect(() => {
    const focus = () => {
      const local = new AbortController();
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
      return local;
    };
    let current: AbortController | undefined;
    const check = () => {
      current?.abort();
      current = focus();
    };
    window.addEventListener("focus", check);
    return () => {
      generation.current++;
      controller.current?.abort();
      current?.abort();
      window.removeEventListener("focus", check);
    };
    // This component is keyed by actor; no selected data survives an actor change.
  }, [expectedAccountId, clearDenied]);
  async function select(selected: File | undefined) {
    if (running.current) return;
    controller.current?.abort();
    const local = new AbortController();
    controller.current = local;
    const id = ++generation.current;
    setFile(null);
    setPreview(null);
    setJournal(null);
    setSelectedName("");
    setError("");
    setDenied(false);
    if (!selected) return;
    setBusy(true);
    try {
      if (selected.size > importLimits.file) importFail("FILE_TOO_LARGE");
      const parsed = await parseBusinessImport(new Uint8Array(await selected.arrayBuffer()));
      if (local.signal.aborted || id !== generation.current) return;
      const saved = loadImportJournal(storage(), expectedAccountId, parsed);
      const checked = await previewBusinessImport(
        api.current(expectedAccountId, local.signal),
        expectedAccountId,
        parsed,
      );
      if (local.signal.aborted || id !== generation.current) return;
      setFile(parsed);
      setPreview(checked);
      setJournal(saved);
      setSelectedName(selected.name);
    } catch (error) {
      if (!local.signal.aborted && id === generation.current) report(error);
    } finally {
      if (id === generation.current) setBusy(false);
    }
  }
  async function start() {
    if (!file || !preview || busy || running.current || denied) return;
    const selected = file,
      id = generation.current,
      local = controller.current;
    if (!local || local.signal.aborted) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await lock(expectedAccountId, local.signal, async () => {
        const result = await runBusinessImport({
          api: api.current(expectedAccountId, local.signal),
          actor: expectedAccountId,
          file: selected,
          storage: storage(),
          signal: local.signal,
          onProgress: (j) => {
            if (id === generation.current && !local.signal.aborted) setJournal(j);
          },
        });
        if (id === generation.current && !local.signal.aborted) setJournal(result);
      });
    } catch (error) {
      if (!local.signal.aborted && id === generation.current) report(error);
    } finally {
      running.current = false;
      if (id === generation.current) setBusy(false);
    }
  }
  const completed = journal?.rows.filter((r) => r.stage === "done").length ?? 0;
  async function newImport() {
    if (!file || busy || running.current || denied) return;
    const local = controller.current;
    if (!local || local.signal.aborted) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await lock(expectedAccountId, local.signal, async () => {
        if (
          !importActor(
            await api.current(expectedAccountId, local.signal).account(),
            expectedAccountId,
          )
        )
          importFail("ACTOR_CHANGED");
        if (local.signal.aborted) importFail("STOPPED");
        retireCompletedImport(storage(), expectedAccountId, file);
        generation.current++;
        setFile(null);
        setPreview(null);
        setJournal(null);
        setSelectedName("");
        if (input.current) input.current.value = "";
      });
    } catch (error) {
      if (!local.signal.aborted) report(error);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const existing = journal
    ? journal.rows.filter((r) => r.stage === "existing").length
    : new Set(preview?.existing.map((r) => r.sourceId)).size;
  const finished =
    !!file && !!journal && journal.rows.every((r) => ["done", "existing"].includes(r.stage));
  const labels = {
    todo: [msg("Spremna"), "wait"],
    created: [msg("Nacrt"), undefined],
    logo: [msg("Spremna za objavu"), "wait"],
    done: [msg("Objavljena"), "ok"],
    existing: [msg("Postoji, preskočena"), undefined],
  } as const satisfies Record<string, readonly [string, Tone | undefined]>;
  return (
    <AdminScreen title={t("Uvoz djelatnosti")}>
      <section className={styles.card} aria-labelledby="uvoz-naslov">
        <div className={styles.cardHead}>
          <div>
            <h2 id="uvoz-naslov">{t("Pripremljeni javni podaci")}</h2>
            <p>{t("Javni podaci i logotipi. Postojeće djelatnosti ostaju sačuvane.")}</p>
          </div>
          {file && selectedName && (
            <Chip icon="doc">
              <bdi>{selectedName}</bdi>
            </Chip>
          )}
        </div>
        <label className={styles.file} htmlFor="business-import-file">
          <Icon name="doc" />
          <div>
            <b>{selectedName || t("Pripremljena JSON datoteka")}</b>
            <small>
              {file
                ? `${t("Pripremljena JSON datoteka")} · ${file.hash.slice(0, 12)}`
                : t("Izaberi datoteku s računara.")}
            </small>
          </div>
          <input
            ref={input}
            id="business-import-file"
            type="file"
            accept="application/json,.json"
            disabled={busy || denied}
            onChange={(e) => void select(e.target.files?.[0])}
          />
          <span className={kit.textLink}>{file ? t("Izaberi drugu") : t("Izaberi datoteku")}</span>
        </label>
        {error && (
          <Note tone="error" icon="warning" role="alert">
            {t(error)}
          </Note>
        )}
        {denied && (
          <Link
            className={kit.textLink}
            href="/prijava?nastavi=%2Fadministracija%2Fuvoz-prijava"
            prefetch={false}
          >
            {t("Na prijavu")}
          </Link>
        )}
        {file && preview && (
          <>
            <div className={styles.tiles}>
              <div>
                <span>{t("Djelatnosti u datoteci")}</span>
                <strong>{file.records.length}</strong>
              </div>
              <div>
                <span>{t("Preskočeno postojećih")}</span>
                <strong>{existing}</strong>
              </div>
              <div>
                <span>{t("Objavljeno")}</span>
                <strong>{completed}</strong>
              </div>
            </div>
            {!finished && preview.missingCategories.length > 0 && (
              <details open>
                <summary>
                  {t("Kategorije za dodavanje ({n})", { n: preview.missingCategories.length })}
                </summary>
                <ul className={styles.list}>
                  {preview.missingCategories.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              </details>
            )}
            <div className={styles.body}>
              <h3>{t("Pregled djelatnosti")}</h3>
              <AdminTable
                label={t("Pregled djelatnosti")}
                columns={[
                  { label: t("Djelatnost") },
                  { label: t("Kategorija") },
                  { label: t("Grad") },
                  { label: t("Logo") },
                  { label: t("Stanje") },
                ]}
                rows={file.records.map((r) => {
                  const state = journal?.rows.find((s) => s.sourceId === r.sourceId),
                    status =
                      state?.stage ??
                      (preview.existing.some((e) => e.sourceId === r.sourceId)
                        ? "existing"
                        : "todo");
                  const [label, tone] = labels[status];
                  return {
                    key: r.sourceId,
                    name: r.business.title,
                    first: (
                      <b>
                        <bdi>{r.business.title}</bdi>
                      </b>
                    ),
                    cells: [
                      [
                        `${r.category.name}${r.category.subcategory ? ` / ${r.category.subcategory}` : ""}`,
                        t("Kategorija"),
                      ],
                      [r.business.city ?? "—", t("Grad")],
                      [
                        r.logo ? (
                          <Chip key="l" tone="ok" icon="check">
                            {t("Ima logo")}
                          </Chip>
                        ) : (
                          <span key="l" className={kit.quiet}>
                            {t("Bez loga")}
                          </span>
                        ),
                        t("Logo"),
                      ],
                      [
                        <State key="s" tone={tone}>
                          {t(label)}
                        </State>,
                        t("Stanje"),
                      ],
                    ],
                  };
                })}
              />
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className="button button-ink"
                disabled={busy || finished || denied}
                onClick={() => void start()}
              >
                {busy
                  ? t("Uvoz je u toku…")
                  : finished
                    ? t("Uvoz završen")
                    : journal
                      ? t("Provjeri i nastavi")
                      : t("Objavi djelatnosti")}
              </button>
              {finished && (
                <button
                  type="button"
                  className="button"
                  disabled={busy || denied}
                  onClick={() => void newImport()}
                >
                  {t("Novi uvoz")}
                </button>
              )}
              <span role="status" aria-live="polite" className={kit.quiet}>
                {finished
                  ? t("Sve potvrđene objave su sačuvane.")
                  : journal?.pending
                    ? t("Radnja čeka potvrdu.")
                    : ""}
              </span>
            </div>
          </>
        )}
      </section>
    </AdminScreen>
  );
}
