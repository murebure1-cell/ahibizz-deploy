"use client";

import { type ReactNode, useRef, useState } from "react";
import { moderationErrorText } from "../moderation/errors";
import { PanelChips, panel } from "../ui/Panel";
import { AdminScreen } from "./AdminScreen";
import { useAdminShell } from "./AdminShell";

type State = "open" | "resolved";
type CasePage<Item> = {
  state: State;
  page: number;
  hasMore: boolean;
  openCount: number;
  items: Item[];
  operatorId: string;
};

/**
 * A whole list of cases of one sort, the open or the resolved ones, a page at a time. Each card
 * decides its own case and says how it ended; the list is then read again.
 */
export function CaseScreen<Item extends { id: string }>({
  design,
  initial,
  read,
  labels,
  empty,
  note,
  children,
}: {
  design: string;
  initial: CasePage<Item>;
  read: (state: State, page: number) => Promise<CasePage<Item>>;
  labels: Record<State, string>;
  /** What an empty list of open ones says. */
  empty: string;
  note: string;
  children: (item: Item, operatorId: string, onDone: (notice: string) => void) => ReactNode;
}) {
  const [data, setData] = useState(initial);
  const [view, setView] = useState({ state: initial.state, page: initial.page });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { refresh } = useAdminShell();
  const turn = useRef(0);

  async function open(state: State, page: number) {
    const mine = ++turn.current;
    setView({ state, page });
    setLoading(true);
    setError("");
    try {
      const next = await read(state, page);
      if (mine === turn.current) setData(next);
    } catch (failure) {
      if (mine === turn.current) setError(moderationErrorText(failure));
    } finally {
      if (mine === turn.current) setLoading(false);
    }
  }
  return (
    <AdminScreen design={design}>
      <PanelChips
        label="Koji slučajevi"
        value={view.state}
        onChange={(state) => {
          setNotice("");
          void open(state, 0);
        }}
        chips={[
          { id: "open", label: labels.open, count: data.openCount },
          { id: "resolved", label: labels.resolved },
        ]}
      />
      {error && (
        <p className={panel.error} role="alert">
          {error}
          <button type="button" onClick={() => void open(view.state, view.page)}>
            Učitaj ponovo
          </button>
        </p>
      )}
      {notice && (
        <p className={panel.done} role="status">
          {notice}
        </p>
      )}
      {data.items.map((item) =>
        children(item, data.operatorId, (done) => {
          setNotice(done);
          refresh();
          void open(view.state, view.page);
        }),
      )}
      {!data.items.length && !loading && !error && (
        <div className={panel.list}>
          <p className={panel.empty}>
            {view.state === "open" ? empty : "Još ništa nije riješeno."}
          </p>
        </div>
      )}
      {(view.page > 0 || data.hasMore) && (
        <nav className={panel.pager} aria-label="Stranice">
          <span />
          <span>
            <button
              type="button"
              className={panel.quiet}
              disabled={loading || view.page === 0}
              onClick={() => void open(view.state, view.page - 1)}
            >
              Prethodna
            </button>
            <button
              type="button"
              className={panel.quiet}
              disabled={loading || !data.hasMore}
              onClick={() => void open(view.state, view.page + 1)}
            >
              Sljedeća
            </button>
          </span>
        </nav>
      )}
      <p className={panel.note}>{note}</p>
    </AdminScreen>
  );
}
