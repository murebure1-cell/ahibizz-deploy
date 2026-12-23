"use client";

import Link from "next/link";
import { membershipTerm } from "../../lib/admin-billing";
import { memberCardPath } from "../../lib/admin-navigation";
import {
  groupDigits,
  kmText,
  type MembershipRow,
  membershipFilterIds,
  membershipFilters,
  membershipListPath,
  membershipsPerPage,
  membershipViewQuery,
  overPackage,
  plainDate,
  readAdminMemberships,
  readMembershipView,
} from "../../lib/admin-overview";
import { heldPaymentsPath } from "../../lib/admin-payments";
import { inThisMonth } from "../../lib/display-date";
import {
  type PackageId,
  packageFreeMonths,
  packageIds,
  packageMonthlyPrice,
  packageName,
} from "../../lib/packages";
import { PanelChips, PanelFigures, PanelSearch, panel } from "../ui/Panel";
import { AdminHead, AdminPager, AdminState } from "./AdminScreen";
import { useAdminResource } from "./admin-data";
import { useListView } from "./list-view";
import styles from "./numbers.module.css";

/** A membership's name; only Business is gold. */
function Name({ id }: { id: PackageId }) {
  return id === "business" ? (
    <span className={panel.tone} data-tone="gold">
      {packageName(id)}
    </span>
  ) : (
    packageName(id)
  );
}

function price(id: PackageId) {
  const free = packageFreeMonths(id);
  return `${packageMonthlyPrice(id)} KM mjesečno${free ? `, prvih ${free} mjeseci besplatno` : ""}`;
}

/** Članarine: who holds which one, until when, and what was paid last. */
export function Memberships({
  accountId,
  billing,
}: {
  accountId: string;
  /** The mode of web billing from the server's render; null while it is off. */
  billing: "test" | "live" | null;
}) {
  const { view, show, words, setWords } = useListView(readMembershipView, membershipListPath);
  const query = membershipViewQuery(view);
  const memberships = useAdminResource(
    accountId,
    `/api/admin/clanarine${query && `?${query}`}`,
    "memberships",
    readAdminMemberships,
  );
  const now = new Date();
  const data = memberships.data;
  return (
    <>
      <AdminHead>
        <PanelSearch
          label="Traži vlasnika"
          placeholder="Vlasnik ili djelatnost"
          value={words}
          onChange={setWords}
          width={280}
        />
        <a
          href={`/api/admin/clanarine?izvoz=csv${query && `&${query}`}`}
          download
          className={`${panel.quiet} ${panel.wide}`}
        >
          Izvezi
        </a>
      </AdminHead>
      {!memberships.error && (
        <PanelFigures
          label="Članarine i uplate"
          figures={[
            ...packageIds.map((id) => ({
              id,
              label: (
                <Link
                  href={membershipListPath({ show: id, q: "", page: 1 })}
                  prefetch={false}
                  className={styles.pick}
                >
                  <Name id={id} />
                </Link>
              ),
              value: data ? groupDigits(data.members[id]) : "…",
              note: price(id),
            })),
            ...(billing
              ? [
                  {
                    id: "uplate",
                    label: `Uplate ${inThisMonth(now)}`,
                    value: data ? kmText(data.paidMonth ?? 0) : "…",
                    note: "članarine i krediti",
                  },
                ]
              : []),
          ]}
        />
      )}
      {billing !== "live" && (
        <p className={panel.note}>
          {billing
            ? "Naplata radi u probnom načinu: uplate ovdje nisu pravi novac."
            : "Naplata je isključena. Članarina se mijenja ručno, na kartici člana."}
        </p>
      )}
      <PanelChips
        label="Koje članarine"
        chips={membershipFilterIds
          // The three memberships are chosen on the figures above, and going over is rare.
          .filter(
            (id) =>
              ["svi", "placaju", "istice", "provjera"].includes(id) ||
              view.show === id ||
              (id === "iznad" && data?.counts.iznad),
          )
          .map((id) => ({ id, label: membershipFilters[id], count: data?.counts[id] }))}
        value={view.show}
        onChange={(next) => show({ show: next })}
      />
      <AdminState of={memberships} rows={5} />
      {data && (
        <>
          <div className={panel.scroll} aria-busy={memberships.loading}>
            {data.rows.length > 0 ? (
              <table className={panel.table}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "25%" }}>
                      Vlasnik
                    </th>
                    <th scope="col" style={{ width: "14%" }}>
                      Članarina
                    </th>
                    <th scope="col" data-wide="" style={{ width: "14%" }}>
                      Djelatnosti
                    </th>
                    <th scope="col" data-wide="" style={{ width: "16%" }}>
                      Plaćena do
                    </th>
                    <th scope="col" data-wide="" style={{ width: "18%" }}>
                      Zadnja uplata
                    </th>
                    <th scope="col" style={{ width: "13%" }}>
                      <span className={panel.srOnly}>Radnja</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <Membership key={row.userId} row={row} now={now} />
                  ))}
                </tbody>
              </table>
            ) : (
              <p className={panel.empty}>
                {view.q
                  ? `Nema vlasnika ni djelatnosti za „${view.q}”.`
                  : "Ovdje nema nijednog člana."}
              </p>
            )}
          </div>
          <AdminPager
            page={view.page}
            size={membershipsPerPage}
            total={data.counts[view.show]}
            onPage={(page) => show({ page })}
          />
        </>
      )}
    </>
  );
}

function Membership({ row, now }: { row: MembershipRow; now: Date }) {
  const over = overPackage(row);
  const term = membershipTerm(row.billing);
  const note = term.note && (
    <span className={term.tone && panel.tone} data-tone={term.tone}>
      {term.note}
    </span>
  );
  return (
    <tr>
      <td>
        <Link href={memberCardPath(row.userId)} prefetch={false} className={panel.who}>
          <span className={panel.two}>
            <span>{row.name}</span>
          </span>
        </Link>
      </td>
      <td>{row.package ? <Name id={row.package} /> : "Bez ograničenja"}</td>
      <td data-wide="">
        <span
          className={over.length ? panel.tone : undefined}
          data-tone={over.length ? "warn" : undefined}
        >
          {row.businesses}
          {row.limit !== null && ` od ${row.limit}`}
        </span>
        {over.length > 0 && <span className={styles.under}>{over.join(" · ")}</span>}
      </td>
      <td data-wide="">
        {term.until ?? note}
        {term.until && note && <span className={styles.under}>{note}</span>}
      </td>
      <td data-wide="">
        <LastPayment row={row} now={now} />
      </td>
      <td>
        <div className={panel.acts}>
          <Link
            href={row.held ? heldPaymentsPath(row.userId) : memberCardPath(row.userId)}
            prefetch={false}
            className={`${row.held ? panel.main : panel.quiet} ${panel.small}`}
          >
            {row.held ? "Riješi" : "Otvori"}
            <span className={panel.srOnly}>: {row.name}</span>
          </Link>
        </div>
      </td>
    </tr>
  );
}

function LastPayment({ row, now }: { row: MembershipRow; now: Date }) {
  if (row.held)
    return (
      <span className={panel.tone} data-tone="danger">
        Čeka provjeru
      </span>
    );
  if (row.lastPayment)
    return `${plainDate(row.lastPayment.at, now)} · ${kmText(row.lastPayment.km, true)}`;
  return row.billing.standing === "free" ? `Besplatno ${packageFreeMonths("basic")} mjeseci` : null;
}
