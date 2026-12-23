"use client";

import Link from "next/link";
import { useState } from "react";
import { memberCardPath } from "../../lib/admin-navigation";
import {
  type PaymentRow,
  paymentFilterIds,
  paymentFilters,
  paymentListPath,
  paymentStates,
  paymentsPerPage,
  paymentViewQuery,
  readPaymentPage,
  readPaymentView,
} from "../../lib/admin-payments";
import { happenedAt } from "../../lib/display-date";
import { PanelChips, PanelSearch, panel } from "../ui/Panel";
import { AdminHead, AdminPager, AdminState } from "./AdminScreen";
import { useAdminShell } from "./AdminShell";
import { useAdminResource } from "./admin-data";
import { useListView } from "./list-view";
import { HeldPaymentSheet } from "./MembershipBilling";
import styles from "./numbers.module.css";

/** "Krediti i uplate": what members paid, spent and got back, and what billing holds for a look. */
export function AdminPayments({
  accountId,
  billing,
}: {
  accountId: string;
  /** The mode of web billing from the server's render; null while it is off. */
  billing: "test" | "live" | null;
}) {
  const { view, show, words, setWords } = useListView(readPaymentView, paymentListPath);
  const query = paymentViewQuery(view);
  const payments = useAdminResource(
    accountId,
    // With billing off there is nothing to ask for.
    billing && `/api/admin/uplate${query && `?${query}`}`,
    "payments",
    readPaymentPage,
  );
  const { refresh } = useAdminShell();
  const [opened, setOpened] = useState<PaymentRow | null>(null);
  const [resolved, setResolved] = useState(false);
  const now = new Date();
  const data = payments.data;
  if (!billing)
    return (
      <>
        <AdminHead />
        <p className={panel.note}>Naplata je isključena, pa ovdje nema uplata ni kredita.</p>
      </>
    );
  return (
    <>
      <AdminHead>
        <PanelSearch
          label="Traži uplate člana"
          placeholder="Ime, email ili djelatnost"
          value={words}
          onChange={setWords}
        />
        <a
          href={`/api/admin/uplate/izvoz${query && `?${query}`}`}
          download
          className={`${panel.quiet} ${panel.wide}`}
        >
          Izvezi
        </a>
      </AdminHead>
      {billing === "test" && (
        <p className={panel.note}>Naplata radi u probnom načinu: uplate ovdje nisu pravi novac.</p>
      )}
      {view.member && data && (
        <p className={styles.only}>
          <span>
            Samo{" "}
            {data.member ? (
              <Link href={memberCardPath(data.member.id)} prefetch={false} className={panel.inline}>
                {data.member.name}
              </Link>
            ) : (
              "obrisan nalog"
            )}
          </span>
          <Link
            href={paymentListPath({ ...view, page: 1, member: null })}
            prefetch={false}
            className={panel.link}
          >
            Prikaži sve
          </Link>
        </p>
      )}
      <PanelChips
        label="Koje uplate"
        chips={paymentFilterIds.map((id) => ({
          id,
          label: paymentFilters[id],
          count: data?.counts[id],
        }))}
        value={view.show}
        onChange={(next) => show({ show: next })}
      />
      {resolved && (
        <p className={panel.done} role="status">
          Označeno kao riješeno.
        </p>
      )}
      <AdminState of={payments} rows={5} />
      {data && (
        <>
          <div className={panel.scroll} aria-busy={payments.loading}>
            {data.rows.length > 0 ? (
              <table className={panel.table}>
                <thead>
                  <tr>
                    <th scope="col" data-wide="" style={{ width: "15%" }}>
                      Kada
                    </th>
                    <th scope="col" style={{ width: "20%" }}>
                      Član
                    </th>
                    <th scope="col" data-wide="" style={{ width: "23%" }}>
                      Šta
                    </th>
                    <th scope="col" data-wide="" style={{ width: "13%" }}>
                      Iznos
                    </th>
                    <th scope="col" data-wide="" style={{ width: "18%" }}>
                      Stanje
                    </th>
                    <th scope="col" style={{ width: "11%" }}>
                      <span className={panel.srOnly}>Radnja</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <Payment
                      key={row.id}
                      row={row}
                      now={now}
                      open={() => {
                        setResolved(false);
                        setOpened(row);
                      }}
                    />
                  ))}
                </tbody>
              </table>
            ) : (
              <p className={panel.empty}>
                {view.q ? `Nema uplate za „${view.q}”.` : "Ovdje nema nijedne uplate."}
              </p>
            )}
          </div>
          <AdminPager
            page={view.page}
            size={paymentsPerPage}
            total={data.counts[view.show]}
            onPage={(page) => show({ page })}
          />
        </>
      )}
      <HeldPaymentSheet
        accountId={accountId}
        row={opened}
        now={now}
        onClose={() => setOpened(null)}
        onResolved={() => {
          setOpened(null);
          setResolved(true);
          payments.reload();
          refresh();
        }}
      />
    </>
  );
}

function Payment({ row, now, open }: { row: PaymentRow; now: Date; open: () => void }) {
  const { member } = row;
  const state =
    row.state === "held" ? (
      <span className={panel.tone} data-tone="danger">
        {paymentStates.held}
      </span>
    ) : (
      paymentStates[row.state]
    );
  return (
    <tr>
      <td data-wide="">{happenedAt(row.at, now)}</td>
      <td>
        {member?.id ? (
          <Link href={memberCardPath(member.id)} prefetch={false} className={panel.two}>
            <span>{member.name}</span>
          </Link>
        ) : (
          (member?.name ?? "Nije poznato")
        )}
        {/* A phone has no room for the columns that say it. */}
        <span className={panel.narrow}>
          <span className={styles.under}>
            {happenedAt(row.at, now)} · {row.what}
            {row.amount && ` · ${row.amount}`} · {state}
          </span>
        </span>
      </td>
      <td data-wide="">
        {row.what}
        {row.detail && <span className={styles.under}>{row.detail}</span>}
      </td>
      <td data-wide="">{row.amount}</td>
      <td data-wide="">
        {state}
        {row.reason && <span className={styles.under}>{row.reason}</span>}
      </td>
      <td>
        {row.held && (
          <div className={panel.acts}>
            <button
              type="button"
              className={`${panel.main} ${panel.small}`}
              aria-haspopup="dialog"
              onClick={open}
            >
              Riješi
              <span className={panel.srOnly}>: {member?.name ?? row.what}</span>
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}
