"use client";

import {
  type LogKind,
  logFilterIds,
  logFilters,
  logPageSize,
  logPath,
  logViewQuery,
  readLogPage,
  readLogView,
} from "../../lib/admin-log";
import { happenedAt } from "../../lib/display-date";
import {
  type PhIconData,
  phArticle,
  phBriefcase,
  phChatCircle,
  phCreditCard,
  phFilmStrip,
  phFlag,
  phShieldCheck,
  phStorefront,
  phUser,
} from "../ph-icons";
import { PanelChips, PanelItem, PanelList, panel } from "../ui/Panel";
import { AdminHead, AdminPager, AdminState } from "./AdminScreen";
import { useAdminResource } from "./admin-data";
import { useListView } from "./list-view";

const icons: Record<LogKind, PhIconData> = {
  member: phUser,
  business: phStorefront,
  reel: phFilmStrip,
  request: phChatCircle,
  report: phFlag,
  investor: phBriefcase,
  payment: phCreditCard,
  content: phArticle,
  administration: phShieldCheck,
};

/** Dnevnik: every decision and every change of the administration, with who made it and when. */
export function AdminLog({ accountId }: { accountId: string }) {
  const { view, show } = useListView(readLogView, logPath);
  const query = logViewQuery(view);
  const log = useAdminResource(
    accountId,
    `/api/admin/dnevnik${query ? `?${query}` : ""}`,
    "log",
    readLogPage,
  );
  const now = new Date();
  return (
    <>
      <AdminHead />
      <PanelChips
        label="Šta dnevnik pokazuje"
        chips={logFilterIds.map((id) => ({ id, label: logFilters[id] }))}
        value={view.show}
        onChange={(next) => show({ show: next })}
      />
      <AdminState of={log} rows={5} />
      {log.data && (
        <div className={panel.section} aria-busy={log.loading}>
          {log.data.rows.length > 0 ? (
            <PanelList>
              {log.data.rows.map((row) => (
                <PanelItem
                  key={row.id}
                  icon={icons[row.kind]}
                  title={row.what}
                  sub={
                    <>
                      {row.subject}
                      {row.who && <span className={panel.narrow}> · {row.who}</span>}
                    </>
                  }
                  end={
                    <>
                      {row.who && <span className={panel.wide}>{row.who} · </span>}
                      {happenedAt(row.at, now)}
                    </>
                  }
                  href={row.href ?? undefined}
                />
              ))}
            </PanelList>
          ) : (
            <p className={panel.empty}>Još nema ničega.</p>
          )}
          {view.show === "promjene" && (
            <p className={panel.note}>
              Za banere, tekstove i članke pamti se samo posljednja promjena.
            </p>
          )}
          <AdminPager
            page={view.page}
            size={logPageSize}
            total={log.data.total}
            onPage={(page) => show({ page })}
          />
        </div>
      )}
    </>
  );
}
