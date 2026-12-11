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
import { ageText } from "../../lib/admin-alerts";
import {
  type AdminDecisions,
  type DecisionColumn,
  type DecisionKind,
  type DecisionRow,
  decisionKinds,
} from "../../lib/admin-overview";
import { bosnianDateTime } from "../../lib/display-date";
import { Sheet } from "../ui/Sheet";
import type { Resource } from "./admin-data";
import { boardKey, order } from "./admin-motion";
import styles from "./admin-web.module.css";
import { DecisionDrawer } from "./DecisionDrawer";
import {
  decide,
  decidesHere,
  decisionHref,
  kindLabels,
  needsConfirmationLink,
  returnLabels,
  sendConfirmationLink,
} from "./decision-actions";
import { AdminRequestError, errorMessage } from "./responses";

const columns: { id: DecisionColumn; title: string; hint: string }[] = [
  { id: "novo", title: "Novo", hint: "Najstarije prvo" },
  { id: "dopuna", title: "Čeka dopunu", hint: "Vraćeno ili čeka potvrdu emaila" },
  {
    id: "rijeseno",
    title: "Riješeno danas",
    hint: "Pusti ovdje pa izaberi Odobri ili Vrati uz razlog",
  },
];
const keyOf = (row: DecisionRow) => `${row.kind}:${row.id}`;
/** An investor application is no contract: its card names the present state, never "Odobreno". */
const outcomeText = (row: DecisionRow) =>
  row.kind === "prijava"
    ? "Riješeno"
    : row.kind === "investitor"
      ? row.outcome === "odobreno"
        ? "Prihvaćen"
        : row.outcome === "vraceno"
          ? "Odbijen"
          : "Kontaktiran"
      : row.outcome === "odobreno"
        ? "Odobreno"
        : "Vraćeno";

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
      setError("Napiši razlog. Vlasnik ga vidi.");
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
      title={row?.kind === "nalog" ? "Odbij registraciju" : "Vrati uz razlog"}
      closeLabel="Zatvori"
    >
      {row && (
        <div className={styles.message}>
          <p className={styles.messageTo}>
            {kindLabels[row.kind]}: <b>{row.title}</b>
          </p>
          {row.kind === "reel" ? (
            <>
              <label htmlFor={field} className={styles.messageLabel}>
                Razlog koji vlasnik vidi
              </label>
              <textarea
                id={field}
                className={styles.messageBody}
                rows={3}
                maxLength={600}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </>
          ) : (
            <p className={styles.messageNote}>
              Nalog ostaje neaktivan i odjavljen. Odluku možeš promijeniti u Članovima i
              djelatnostima.
            </p>
          )}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.danger}
              disabled={busy}
              onClick={() => void submit()}
            >
              {row.kind === "nalog" ? "Odbij" : "Vrati"}
            </button>
            <button type="button" className={styles.secondary} onClick={onClose}>
              Odustani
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [returning, setReturning] = useState<DecisionRow | null>(null);
  const [sent, setSent] = useState(false);
  if (needsConfirmationLink(row)) {
    const send = async () => {
      if (busy) return;
      setBusy(true);
      setError("");
      try {
        await sendConfirmationLink(accountId, row);
        setSent(true);
      } catch (failure) {
        setError(
          failure instanceof AdminRequestError && failure.status === 409
            ? "Već je potvrdio e-mail."
            : "E-mail nije poslan. Pokušaj ponovo za minut.",
        );
      } finally {
        setBusy(false);
      }
    };
    return (
      <span className={styles.cardActions}>
        {sent ? (
          <span role="status" className={styles.small}>
            Link poslan
          </span>
        ) : (
          <button
            type="button"
            className={styles.smallPrimary}
            disabled={busy}
            onClick={() => void send()}
          >
            {busy ? "Šaljem…" : "Pošalji ponovo potvrdu"}
          </button>
        )}
        {error && (
          <span role="alert" className={styles.errorInline}>
            {error}
          </span>
        )}
      </span>
    );
  }
  if (!decidesHere(row)) {
    const href = decisionHref(row);
    return href ? (
      <Link href={href} className={styles.small} prefetch={false}>
        Otvori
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
        className={styles.smallPrimary}
        disabled={busy}
        onClick={() => void approve()}
      >
        Odobri
      </button>
      <button
        type="button"
        className={styles.small}
        disabled={busy}
        onClick={() => setReturning(row)}
      >
        {returnLabels[row.kind] ?? "Vrati"}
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
        `${row.title} ${row.detail} ${row.reason ?? ""} ${row.business?.city ?? ""}`
          .toLocaleLowerCase("bs")
          .includes(needle)),
  );
  const ordered = columns.flatMap((column) => visible.filter((row) => row.column === column.id));
  const doneToday = rows.filter((row) => row.column === "rijeseno").length;
  const openIndex = open ? ordered.findIndex((row) => keyOf(row) === open) : -1;

  function focusCard(key: string) {
    setFocused(key);
    board.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`)?.focus();
  }
  async function approve(row: DecisionRow) {
    try {
      await decide(accountId, row, "approve");
      setNotice(`${kindLabels[row.kind]} „${row.title}” je odobren.`);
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
        className={styles.decisionCard}
        data-kind={row.kind}
        data-dragging={dragging || undefined}
        data-admin-anim={dragging ? "float" : "rise"}
        style={
          dragging ? { translate: `${drag.dx}px ${drag.dy}px`, ...order(index) } : order(index)
        }
        aria-label={`${kindLabels[row.kind]}: ${row.title}`}
        onFocus={() => setFocused(key)}
        onPointerDown={pointerDown(row)}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={() => setDrag(null)}
      >
        <span className={styles.cardTop}>
          <span className={styles.kind} data-kind={row.kind}>
            {kindLabels[row.kind]}
          </span>
          <span className={styles.age}>
            {row.column === "rijeseno"
              ? bosnianDateTime(row.at).slice(-5)
              : now
                ? ageText(row.at, now)
                : ""}
          </span>
        </span>
        <b className={styles.cardTitleText}>{row.title}</b>
        <small className={styles.cardDetail}>{row.detail}</small>
        {row.reason && <small className={styles.reason}>Razlog: {row.reason}</small>}
        {row.column === "rijeseno" ? (
          <span className={styles.outcome} data-outcome={row.outcome}>
            {outcomeText(row)}
          </span>
        ) : row.column === "novo" ? (
          <DecisionCardActions accountId={accountId} row={row} onDecided={onDecided} />
        ) : null}
      </article>
    );
  }

  return (
    <div className={styles.stack}>
      <div className={styles.boardBar}>
        <p className={styles.boardSummary}>
          {decisions.data
            ? `${decisions.data.open} otvoreno · ${doneToday} riješeno danas`
            : decisions.loading
              ? "Učitavam…"
              : ""}
          {decisions.data?.truncated && " · prikazano prvih 100 po vrsti"}
        </p>
        <input
          type="search"
          className={styles.search}
          placeholder="Traži ime, grad ili razlog"
          aria-label="Traži odluke"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <fieldset className={styles.segmented}>
          <legend className={styles.srOnly}>Prikaz</legend>
          <button type="button" aria-pressed={view === "ploca"} onClick={() => setView("ploca")}>
            Ploča
          </button>
          <button type="button" aria-pressed={view === "lista"} onClick={() => setView("lista")}>
            Lista
          </button>
        </fieldset>
      </div>
      <fieldset className={styles.chips}>
        <legend className={styles.srOnly}>Vrsta</legend>
        {(["sve", ...decisionKinds] as const).map((id) => (
          <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>
            {id === "sve" ? "Sve" : kindLabels[id]} <b>{counts[id] ?? 0}</b>
          </button>
        ))}
        <span className={styles.chipNote}>Najstarije prvo</span>
      </fieldset>
      <p className={styles.hint}>
        Prevuci karticu u Riješeno pa izaberi Odobri ili Vrati uz razlog. Tastatura: J / K kroz
        kartice na ploči · A odobri · R vrati · Enter detalj.
      </p>
      <p className={styles.srOnly} aria-live="polite">
        {notice}
      </p>
      {decisions.error && (
        <p role="alert" className={styles.error}>
          {decisions.error}{" "}
          <button type="button" className={styles.link} onClick={decisions.reload}>
            Pokušaj ponovo
          </button>
        </p>
      )}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the board's keys are an alternative to the visible buttons on every card. */}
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
                    <h2 id={`kolona-${column.id}`}>{column.title}</h2>
                    <b>{items.length}</b>
                  </header>
                  {column.id === "rijeseno" && <p className={styles.dropHint}>{column.hint}</p>}
                  <div className={styles.columnCards}>
                    {items.map((row) => card(row, ordered.indexOf(row)))}
                    {!items.length && <p className={styles.empty}>Prazno.</p>}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Vrsta</th>
                  <th scope="col">Naziv</th>
                  <th scope="col">Opis</th>
                  <th scope="col">Stanje</th>
                  <th scope="col">Vrijeme</th>
                  <th scope="col">
                    <span className={styles.srOnly}>Radnje</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((row, index) => (
                  <tr key={keyOf(row)} data-admin-anim="rise" style={order(index)}>
                    <td>
                      <span className={styles.kind} data-kind={row.kind}>
                        {kindLabels[row.kind]}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={styles.link}
                        onClick={() => setOpen(keyOf(row))}
                      >
                        {row.title}
                      </button>
                    </td>
                    <td>{row.detail}</td>
                    <td>
                      {row.column === "rijeseno"
                        ? outcomeText(row)
                        : columns.find((column) => column.id === row.column)?.title}
                    </td>
                    <td>{now ? ageText(row.at, now) : ""}</td>
                    <td>
                      {row.column === "novo" && (
                        <DecisionCardActions
                          accountId={accountId}
                          row={row}
                          onDecided={onDecided}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!ordered.length && decisions.data && (
              <p className={styles.empty}>Ništa ne odgovara.</p>
            )}
          </div>
        )}
      </div>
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
