"use client";

import Link from "next/link";
import {
  type MemberRow,
  memberFilterIds,
  memberFilters,
  memberListPath,
  memberStages,
  membersPerPage,
  memberViewQuery,
  readMemberPage,
  readMemberView,
} from "../../lib/admin-members";
import { memberCardPath } from "../../lib/admin-navigation";
import { lastSeen, reminderDay } from "../../lib/display-date";
import { packageName } from "../../lib/packages";
import { PanelChips, PanelFace, PanelSearch, panel } from "../ui/Panel";
import { AdminHead, AdminPager, AdminState } from "./AdminScreen";
import { useAdminResource } from "./admin-data";
import { useListView } from "./list-view";

/** Svi članovi: how far each one has come. The filter, the search and the page are the address. */
export function AdminMembers({ accountId }: { accountId: string }) {
  const { view, show, words, setWords } = useListView(readMemberView, memberListPath);
  const query = memberViewQuery(view);
  const members = useAdminResource(
    accountId,
    `/api/admin/clanovi${query ? `?${query}` : ""}`,
    "members",
    readMemberPage,
  );
  const now = new Date();
  const data = members.data;
  return (
    <>
      <AdminHead>
        <PanelSearch
          label="Traži člana"
          placeholder="Ime, email ili telefon"
          value={words}
          onChange={setWords}
        />
        <a
          href={`/api/admin/clanovi/izvoz${query ? `?${query}` : ""}`}
          download
          className={`${panel.quiet} ${panel.wide}`}
        >
          Izvezi
        </a>
      </AdminHead>
      <PanelChips
        label="Dokle je član"
        chips={memberFilterIds
          // Accounts have opened by themselves since the opening; the old queue shows if it holds
          // any. The long wait for a confirmed e-mail is opened from Danas.
          .filter(
            (id) =>
              view.show === id ||
              (id === "odobrenje" ? Boolean(data?.counts[id]) : id !== "email-dugo"),
          )
          .map((id) => ({ id, label: memberFilters[id], count: data?.counts[id] }))}
        value={view.show}
        onChange={(next) => show({ show: next })}
      />
      <AdminState of={members} rows={5} />
      {data && (
        <>
          <div className={panel.scroll} aria-busy={members.loading}>
            {data.rows.length > 0 ? (
              <table className={panel.table}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "27%" }}>
                      Član
                    </th>
                    <th scope="col" data-wide="" style={{ width: "18%" }}>
                      Dokle je
                    </th>
                    <th scope="col" data-wide="" style={{ width: "10%" }}>
                      Djelatnosti
                    </th>
                    <th scope="col" data-wide="" style={{ width: "11%" }}>
                      Članarina
                    </th>
                    <th scope="col" data-wide="" style={{ width: "14%" }}>
                      Zadnja prijava
                    </th>
                    <th scope="col" data-wide="" style={{ width: "20%" }}>
                      Podsjetnik
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <Member key={row.id} row={row} now={now} />
                  ))}
                </tbody>
              </table>
            ) : (
              <p className={panel.empty}>
                {view.q ? `Nema člana za „${view.q}”.` : "Ovdje nema nijednog člana."}
              </p>
            )}
          </div>
          <AdminPager
            page={view.page}
            size={membersPerPage}
            total={data.counts[view.show]}
            onPage={(page) => show({ page })}
          />
        </>
      )}
    </>
  );
}

function Member({ row, now }: { row: MemberRow; now: Date }) {
  const stage: { label: string; tone?: string } = memberStages[row.stage];
  const day = row.reminder && reminderDay(row.reminder.on, now);
  return (
    <tr>
      <td>
        <Link href={memberCardPath(row.id)} prefetch={false} className={panel.who}>
          <PanelFace name={row.name} />
          <span className={panel.two}>
            <span>{row.name}</span>
            <span>
              <span className={panel.wide}>{row.email}</span>
              {/* A phone has no room for the column that says it. */}
              <span className={`${panel.tone} ${panel.narrow}`} data-tone={stage.tone}>
                {stage.label}
              </span>
            </span>
          </span>
        </Link>
      </td>
      <td data-wide="">
        <span className={panel.tone} data-tone={stage.tone}>
          {stage.label}
        </span>
      </td>
      <td data-wide="">{row.businesses || ""}</td>
      <td data-wide="">
        {row.membership &&
          (row.membership === "business" ? (
            <span className={panel.tone} data-tone="gold">
              {packageName(row.membership)}
            </span>
          ) : (
            packageName(row.membership)
          ))}
      </td>
      <td data-wide="">{row.lastSeen ? lastSeen(row.lastSeen, now) : "nijednom"}</td>
      <td data-wide="">
        {row.reminder && day && (
          <span
            className={day.due ? panel.tone : undefined}
            data-tone={day.due ? "warn" : undefined}
          >
            {day.text}: {row.reminder.body.split("\n", 1)[0]}
          </span>
        )}
      </td>
    </tr>
  );
}
