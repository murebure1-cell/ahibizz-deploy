"use client";

import Link from "next/link";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type AdminDecisions,
  type DecisionColumn,
  type DecisionKind,
  type DecisionRow,
  decisionKinds,
} from "../../lib/admin-overview";
import { bosnianDateTime } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import {
  AdminTable,
  Avatar,
  ErrorBox,
  Kind,
  kit,
  Note,
  Pills,
  SearchField,
  SkeletonRows,
  State,
  useAgo,
} from "./AdminKit";
import type { Resource } from "./admin-data";
import { boardKey, order } from "./admin-motion";
import { DecisionDrawer, kindIds, outcomeName, SendConfirmationLink } from "./DecisionDrawer";
import {
  decide,
  decidesHere,
  decisionHref,
  decisionTitle,
  kindLabels,
  needsConfirmationLink,
  returnLabels,
} from "./decision-actions";
import styles from "./decision-board.module.css";
import { errorMessage } from "./responses";

const columns: { id: DecisionColumn; title: string; hint: string }[] = [
  { id: "novo", title: msg("Novo"), hint: msg("Najstarije prvo") },
  { id: "dopuna", title: msg("Čeka dopunu"), hint: msg("Vraćeno ili čeka potvrdu emaila") },
  {
    id: "rijeseno",
    title: msg("Riješeno danas"),
    hint: msg("Pusti ovdje pa izaberi Odobri ili Vrati uz razlog"),
  },
];
const keyOf = (row: DecisionRow) => `${row.kind}:${row.id}`;
/**
 * Sending back: a Reel needs a reason the owner sees; an account is refused only after a
 * second, explicit press. Nothing is decided by dragging alone.
 */
export function ReturnSheet({
  accountId,
  row,
  onClose,
  onDone,
}: {
  accountId: string;
  row: DecisionRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const field = useId();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: another card starts with an empty reason.
  useEffect(() => {
    setReason("");
    setError("");
    setBusy(false);
  }, [row]);
  async function submit() {
    if (!row || busy) return;
    if (row.kind === "reel" && !reason.trim()) {
      setError(t("Napiši razlog. Vlasnik ga vidi."));
      return;
    }
    setBusy(true);
    try {
      await decide(accountId, row, "return", reason);
      onDone();
      onClose();
    } catch (failure) {
      setBusy(false);
      setError(errorMessage(failure));
    }
  }
  return (
    <Sheet
      open={row !== null}
      onClose={onClose}
      title={row?.kind === "nalog" ? t("Odbij registraciju") : t("Vrati uz razlog")}
      closeLabel={t("Zatvori")}
    >
      {row && (
        <div className={kit.form}>
          <p>
            {t(kindLabels[row.kind])}: <b>{decisionTitle(row, t)}</b>
          </p>
          {row.kind === "reel" ? (
            <div className={kit.field}>
              <label htmlFor={field} className={kit.fieldLabel}>
                {t("Razlog koji vlasnik vidi")}
              </label>
              <textarea
                id={field}
                className={kit.input}
                rows={3}
                maxLength={600}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          ) : (
            <Note>
              {t("Nalog ostaje neaktivan i odjavljen. Odluku možeš promijeniti u Članovima.")}
            </Note>
          )}
          {error && (
            <Note tone="error" icon="warning" role="alert">
              {error}
            </Note>
          )}
          <div className={styles.sheetActions}>
            <button type="button" className="button" onClick={onClose}>
              {t("Odustani")}
            </button>
            <button
              type="button"
              className="button button-danger"
              disabled={busy}
              onClick={() => void submit()}
            >
              {row.kind === "nalog" ? t("Odbij") : t("Vrati")}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** Odobri and Vrati on a card, or a way to the screen where that kind is decided. */
export function DecisionCardActions({
  accountId,
  row,
  onDecided,
}: {
  accountId: string;
  row: DecisionRow;
  onDecided: () => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [returning, setReturning] = useState<DecisionRow | null>(null);
  if (needsConfirmationLink(row))
    return (
      <SendConfirmationLink
        accountId={accountId}
        row={row}
        small
        className={styles.cardActions}
        errorClassName={styles.errorInline}
      />
    );
  if (!decidesHere(row)) {
    const href = decisionHref(row);
    return href ? (
      <Link href={href} className="button button-small" prefetch={false}>
        {t("Otvori")}
      </Link>
    ) : null;
  }
  async function approve() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await decide(accountId, row, "approve");
      onDecided();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className={styles.cardActions}>
      <button
        type="button"
        className="button button-primary button-small"
        disabled={busy}
        onClick={() => void approve()}
      >
        {t("Odobri")}
      </button>
      <button
        type="button"
        className={`button button-small ${kit.dangerOutline}`}
        disabled={busy}
        onClick={() => setReturning(row)}
      >
        {t(returnLabels[row.kind] ?? "Vrati")}
      </button>
      {error && (
        <span role="alert" className={styles.errorInline}>
          {error}
        </span>
      )}
      <ReturnSheet
        accountId={accountId}
        row={returning}
        onClose={() => setReturning(null)}
        onDone={onDecided}
      />
    </span>
  );
}

/**
 * Every queue on one board: Novo, Čeka dopunu and Riješeno danas. A card dragged to Riješeno
 * opens the decision; the same is reached with the buttons, a click, or J/K, A, R and Enter while
 * the board has focus.
 */
export function DecisionBoard({
  accountId,
  decisions,
  onDecided,
}: {
  accountId: string;
  decisions: Resource<AdminDecisions>;
  onDecided: () => void;
}) {
  const t = useT();
  const ago = useAgo();
  const [kind, setKind] = useState<DecisionKind | "sve">("sve");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"ploca" | "lista">("ploca");
  const [focused, setFocused] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [returning, setReturning] = useState<DecisionRow | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [drag, setDrag] = useState<{
    key: string;
    x: number;
    y: number;
    dx: number;
    dy: number;
    over: DecisionColumn | null;
  } | null>(null);
  const board = useRef<HTMLDivElement>(null);
  useEffect(() => setNow(Date.now()), []);
  const rows = decisions.data?.rows ?? [];
  const counts = useMemo(() => {
    const result: Record<string, number> = { sve: 0 };
    for (const row of rows)
      if (row.column === "novo") {
        result.sve = (result.sve ?? 0) + 1;
        result[row.kind] = (result[row.kind] ?? 0) + 1;
      }
    return result;
  }, [rows]);
  const needle = query.trim().toLocaleLowerCase("bs");
  const visible = rows.filter(
    (row) =>
      (kind === "sve" || row.kind === kind) &&
      (!needle ||
        `${row.title} ${t(row.title)} ${row.detail} ${t(row.detail)} ${row.reason ?? ""} ${row.business?.city ?? ""}`
          .toLocaleLowerCase("bs")
          .includes(needle)),
  );
  const ordered = columns.flatMap((column) => visible.filter((row) => row.column === column.id));
  const doneToday = rows.filter((row) => row.column === "rijeseno").length;
  const openIndex = open ? ordered.findIndex((row) => keyOf(row) === open) : -1;
  const when = (row: DecisionRow) =>
    row.column === "rijeseno" ? bosnianDateTime(row.at).slice(-5) : now ? ago(row.at, now) : "";
  const stateOf = (row: DecisionRow) =>
    row.column === "rijeseno"
      ? t(outcomeName(row))
      : t(columns.find((column) => column.id === row.column)?.title ?? "");

  function focusCard(key: string) {
    setFocused(key);
    board.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`)?.focus();
  }
  async function approve(row: DecisionRow) {
    try {
      await decide(accountId, row, "approve");
      setNotice(
        t("{vrsta} „{naziv}” je odobren.", {
          vrsta: t(kindLabels[row.kind]),
          naziv: decisionTitle(row, t),
        }),
      );
      onDecided();
    } catch (failure) {
      setNotice(errorMessage(failure));
    }
  }
  function onKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    // The keys belong to the board only. They act on the card that holds the focus right now,
    // never on a remembered one, and never on a key pressed inside a sheet or dialog.
    if (view !== "ploca") return;
    const target = event.target as HTMLElement;
    if (target.closest("dialog, [role='dialog'], [aria-modal='true']")) return;
    const key = boardKey(event);
    if (!key || !ordered.length) return;
    const current = target.closest<HTMLElement>("[data-card]")?.dataset.card;
    const index = current ? ordered.findIndex((row) => keyOf(row) === current) : -1;
    const row = index >= 0 ? ordered[index] : undefined;
    if (key === "j" || key === "k") {
      event.preventDefault();
      const next =
        ordered[Math.min(ordered.length - 1, Math.max(0, index + (key === "j" ? 1 : -1)))];
      if (next) focusCard(keyOf(next));
    } else if (key === "a" && row && decidesHere(row)) {
      event.preventDefault();
      void approve(row);
    } else if (key === "r" && row && decidesHere(row)) {
      event.preventDefault();
      setReturning(row);
    } else if (key === "Enter" && row && target.dataset.card) {
      event.preventDefault();
      setOpen(keyOf(row));
    }
  }

  function pointerDown(row: DecisionRow) {
    return (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      if ((event.target as HTMLElement).closest("button, a")) return;
      setDrag({ key: keyOf(row), x: event.clientX, y: event.clientY, dx: 0, dy: 0, over: null });
    };
  }
  function pointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (!drag) return;
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 6 && !event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.setPointerCapture(event.pointerId);
    const column = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-column]")?.dataset.column as DecisionColumn | undefined;
    setDrag({ ...drag, dx, dy, over: column ?? null });
  }
  function pointerUp(event: ReactPointerEvent<HTMLElement>) {
    if (!drag) return;
    const moved = Math.abs(drag.dx) + Math.abs(drag.dy) > 6;
    const key = drag.key,
      over = drag.over;
    setDrag(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    // Dropping on Riješeno opens the decision; the drop itself decides nothing.
    if (moved && over === "rijeseno") setOpen(key);
    else if (!moved) setOpen(key);
  }

  function card(row: DecisionRow, index: number) {
    const key = keyOf(row);
    const dragging = drag?.key === key && Math.abs(drag.dx) + Math.abs(drag.dy) > 6;
    return (
      <article
        key={key}
        data-card={key}
        tabIndex={focused === key || (!focused && index === 0) ? 0 : -1}
        className={styles.card}
        aria-current={open === key || undefined}
        data-dragging={dragging || undefined}
        data-admin-anim={dragging ? "float" : "rise"}
        style={
          dragging ? { translate: `${drag.dx}px ${drag.dy}px`, ...order(index) } : order(index)
        }
        aria-label={`${t(kindLabels[row.kind])}: ${decisionTitle(row, t)}`}
        onFocus={() => setFocused(key)}
        onPointerDown={pointerDown(row)}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={() => setDrag(null)}
      >
        <span className={styles.cardTop}>
          <Kind kind={kindIds[row.kind]}>{t(kindLabels[row.kind])}</Kind>
          <span className={kit.age}>{when(row)}</span>
        </span>
        <span className={styles.cardBody}>
          <Avatar name={decisionTitle(row, t)} size={40} />
          <span>
            <b>
              <bdi>{decisionTitle(row, t)}</bdi>
            </b>
            <small>{t(row.detail)}</small>
          </span>
        </span>
        {row.reason && (
          <small className={styles.reason}>
            {t("Razlog")}: {row.reason}
          </small>
        )}
        {row.column === "rijeseno" ? (
          <State tone={row.outcome === "vraceno" ? undefined : "ok"}>{t(outcomeName(row))}</State>
        ) : row.column === "novo" ? (
          <DecisionCardActions accountId={accountId} row={row} onDecided={onDecided} />
        ) : null}
      </article>
    );
  }

  return (
    <div className={styles.stack}>
      <div className={kit.toolbar}>
        <p className={kit.quiet}>
          {decisions.data &&
            t("{otvoreno} otvoreno · {rijeseno} riješeno danas · najstarije prvo", {
              otvoreno: decisions.data.open,
              rijeseno: doneToday,
            })}
          {decisions.data?.truncated && ` · ${t("prikazano prvih 100 po vrsti")}`}
        </p>
        <span className={kit.toolbarEnd}>
          <SearchField
            label={t("Traži odluke")}
            placeholder={t("Traži ime, grad ili razlog")}
            value={query}
            onChange={setQuery}
          />
          <fieldset className={kit.viewToggle}>
            <legend className={kit.sr}>{t("Prikaz")}</legend>
            <button
              type="button"
              aria-pressed={view === "ploca"}
              aria-label={t("Ploča")}
              onClick={() => setView("ploca")}
            >
              <Icon name="grid" />
            </button>
            <button
              type="button"
              aria-pressed={view === "lista"}
              aria-label={t("Lista")}
              onClick={() => setView("lista")}
            >
              <Icon name="menu" />
            </button>
          </fieldset>
        </span>
      </div>
      <div className={styles.kinds}>
        <Pills
          label={t("Vrsta")}
          row
          value={kind}
          onChange={setKind}
          items={(["sve", ...decisionKinds] as const).map((id) => ({
            id,
            label: id === "sve" ? t("Sve") : t(kindLabels[id]),
            count: decisions.data ? (counts[id] ?? 0) : null,
          }))}
        />
      </div>
      {view === "ploca" && (
        <p className={kit.keysHint}>
          {t(
            "Prevuci karticu u Riješeno pa izaberi Odobri ili Vrati uz razlog. Tastatura: J / K kroz kartice na ploči · A odobri · R vrati · Enter detalj.",
          )}
        </p>
      )}
      <p className={kit.sr} aria-live="polite">
        {notice}
      </p>
      {decisions.error ? (
        <ErrorBox text={decisions.error} onRetry={decisions.reload} />
      ) : !decisions.data ? (
        <SkeletonRows count={4} />
      ) : (
        // biome-ignore lint/a11y/noStaticElementInteractions: the board's keys are an alternative to the visible buttons on every card.
        <div ref={board} onKeyDown={onKey} aria-busy={decisions.loading || undefined}>
          {view === "ploca" ? (
            <div className={styles.board}>
              {columns.map((column) => {
                const items = visible.filter((row) => row.column === column.id);
                return (
                  <section
                    key={column.id}
                    data-column={column.id}
                    className={styles.column}
                    data-over={drag?.over === column.id || undefined}
                    aria-labelledby={`kolona-${column.id}`}
                  >
                    <header className={styles.columnHead}>
                      <h2 id={`kolona-${column.id}`}>{t(column.title)}</h2>
                      <b>{items.length}</b>
                    </header>
                    {column.id === "rijeseno" && (
                      <p className={styles.dropHint}>{t(column.hint)}</p>
                    )}
                    <div className={styles.cards}>
                      {items.map((row) => card(row, ordered.indexOf(row)))}
                      {!items.length && <p className={styles.empty}>{t("Ovdje nema ničega.")}</p>}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : ordered.length ? (
            <AdminTable
              label={t("Sve odluke")}
              columns={[
                { label: t("Naziv") },
                { label: t("Vrsta") },
                { label: t("Opis") },
                { label: t("Stanje") },
                { label: t("Vrijeme") },
                { label: t("Radnje"), hidden: true },
              ]}
              selected={open}
              onOpen={setOpen}
              rows={ordered.map((row) => ({
                key: keyOf(row),
                name: decisionTitle(row, t),
                first: (
                  <button
                    type="button"
                    className={kit.textLink}
                    onClick={() => setOpen(keyOf(row))}
                  >
                    <bdi>{decisionTitle(row, t)}</bdi>
                  </button>
                ),
                cells: [
                  [
                    <Kind key="k" kind={kindIds[row.kind]}>
                      {t(kindLabels[row.kind])}
                    </Kind>,
                    t("Vrsta"),
                  ],
                  [t(row.detail), t("Opis")],
                  [stateOf(row), t("Stanje")],
                  [when(row), t("Vrijeme")],
                ],
                actions:
                  row.column === "novo" ? (
                    <DecisionCardActions accountId={accountId} row={row} onDecided={onDecided} />
                  ) : null,
              }))}
            />
          ) : (
            <p className={kit.quiet}>{t("Ništa ne odgovara.")}</p>
          )}
        </div>
      )}
      <DecisionDrawer
        accountId={accountId}
        rows={ordered}
        index={openIndex}
        onMove={(next) => {
          const row = ordered[next];
          if (row) setOpen(keyOf(row));
        }}
        onClose={() => {
          const key = open;
          setOpen(null);
          if (key) requestAnimationFrame(() => focusCard(key));
        }}
        onReturn={(row) => setReturning(row)}
        onDecided={() => {
          setOpen(null);
          onDecided();
        }}
      />
      <ReturnSheet
        accountId={accountId}
        row={returning}
        onClose={() => setReturning(null)}
        onDone={() => {
          setOpen(null);
          onDecided();
        }}
      />
    </div>
  );
}
