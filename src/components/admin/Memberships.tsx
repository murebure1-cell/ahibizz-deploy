"use client";

import { useState } from "react";
import { overPackage } from "../../lib/admin-alerts";
import { readAdminMemberships } from "../../lib/admin-overview";
import { accountDate } from "../../lib/display-date";
import {
  packageBusinessLimit,
  packageFreeMonths,
  packageIds,
  packageMonthlyPrice,
  packageName,
} from "../../lib/packages";
import { Icon } from "../Icon";
import { AccountPackage } from "./AccountPackage";
import { useAdminResource } from "./admin-data";
import { CountUp, order } from "./admin-motion";
import styles from "./admin-web.module.css";
import {
  type BillingLoader,
  billingCell,
  HeldEvents,
  type HeldResolver,
  useAdminBilling,
} from "./MembershipBilling";

const price = (value: number) => `${value.toFixed(2).replace(".", ",")} KM`;
function terms(id: (typeof packageIds)[number]) {
  const free = packageFreeMonths(id);
  const limit = packageBusinessLimit(id);
  const reach = limit === 1 ? "jedna djelatnost" : `do ${limit} djelatnosti`;
  return free
    ? `${reach} · ${free} mjeseci bez plaćanja, pa ${price(packageMonthlyPrice(id))}`
    : `${reach} · ${price(packageMonthlyPrice(id))} mjesečno`;
}

/**
 * Who holds which članarina. The database keeps only the članarina and its manual changes: no
 * start, end, free-until date or payment, so none is shown. Changing one is the existing manual
 * choice with a reason, one account at a time; charging stays off.
 */
export function Memberships({
  accountId,
  billing: billingMode = null,
  billingLoader,
  heldResolver,
}: {
  accountId: string;
  /** The mode of web billing from the server's render. Null (off): its interface is never asked. */
  billing?: "test" | "live" | null;
  /** For the preview pages only: stand-ins for the billing interfaces. */
  billingLoader?: BillingLoader;
  heldResolver?: HeldResolver;
}) {
  // Billing, when it is on: null while it is off, and the screen is then exactly as before.
  const { billing, failed, reload, resolve } = useAdminBilling(
    accountId,
    billingMode !== null || billingLoader !== undefined,
    billingLoader,
    heldResolver,
  );
  // What the texts follow: known before anything is loaded, so the screen never shows the
  // billing-off words first and then changes them.
  const mode = billingMode ?? billing?.mode ?? null;
  const billed = new Map((billing?.accounts ?? []).map((account) => [account.userId, account]));
  const data = useAdminResource(
    accountId,
    "/api/admin/clanarine",
    "memberships",
    readAdminMemberships,
  );
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"sve" | "iznad" | (typeof packageIds)[number]>("sve");
  const needle = query.trim().toLocaleLowerCase("bs");
  const rows = (data.data?.rows ?? []).filter(
    (row) =>
      (filter === "sve" ||
        (filter === "iznad" ? overPackage(row).length > 0 : row.package === filter)) &&
      (!needle ||
        `${row.name} ${row.businessTitles.join(" ")}`.toLocaleLowerCase("bs").includes(needle)),
  );
  const counts = data.data?.counts;
  const total = counts ? counts.basic + counts.startup + counts.business : 0;
  const over = data.data?.rows.filter((row) => overPackage(row).length > 0).length ?? 0;
  return (
    <div className={styles.stack}>
      <div className={styles.boardBar}>
        <p className={styles.boardSummary}>
          {counts
            ? `${total} vlasnika djelatnosti s članarinom · ko ima koju`
            : data.loading
              ? "Učitavam…"
              : ""}
        </p>
        <input
          type="search"
          className={styles.search}
          placeholder="Vlasnik ili djelatnost"
          aria-label="Traži vlasnika ili djelatnost"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <a className={styles.secondary} href="/api/admin/clanarine?izvoz=csv" download>
          <Icon name="download" /> Izvezi CSV
        </a>
      </div>
      {data.error && (
        <p role="alert" className={styles.error}>
          {data.error}{" "}
          <button type="button" className={styles.link} onClick={data.reload}>
            Pokušaj ponovo
          </button>
        </p>
      )}
      <ol className={styles.tiles} aria-busy={data.loading || undefined}>
        {packageIds.map((id, index) => (
          <li key={id} className={styles.tile} data-admin-anim="rise" style={order(index)}>
            <span className={styles.tileHead}>
              <span className={styles.packageName} data-package={id}>
                {packageName(id)}
              </span>
            </span>
            <strong className={styles.tileValue}>
              {counts ? <CountUp value={counts[id]} /> : "…"}
            </strong>
            <small>{terms(id)}</small>
          </li>
        ))}
        <li className={styles.tile} data-admin-anim="rise" style={order(3)}>
          <span className={styles.tileHead}>
            <span>Ukupno</span>
          </span>
          <strong className={styles.tileValue}>{counts ? <CountUp value={total} /> : "…"}</strong>
          <small>
            {mode
              ? `ručna dodjela i naplata · Dodo (${mode})`
              : "ručna dodjela · naplata isključena"}
          </small>
        </li>
      </ol>
      {!mode && (
        <p className={styles.missing}>
          Početak, kraj, „besplatno do” i preostali dani nisu u bazi: čeka odluku od kada teče
          članarina i od kada se broji besplatna godina za Basic. Zato ovdje nema isteka ni
          podsjetnika.
        </p>
      )}
      <fieldset className={styles.chips}>
        <legend className={styles.srOnly}>Filter</legend>
        {(["sve", ...packageIds, "iznad"] as const).map((id) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {id === "sve" ? "Svi" : id === "iznad" ? "Iznad članarine" : packageName(id)}{" "}
            <b>
              {id === "sve"
                ? (data.data?.rows.length ?? 0)
                : id === "iznad"
                  ? over
                  : (data.data?.rows.filter((row) => row.package === id).length ?? 0)}
            </b>
          </button>
        ))}
      </fieldset>
      {mode ? (
        <p className={styles.hint}>
          Plaćene članarine uključuje i isključuje naplata. Ručna promjena ostaje moguća i naplata
          je ne poništava.
        </p>
      ) : (
        <p className={styles.hint}>
          Naplata je isključena: promjena je ručna, s razlogom, i ništa ne naplaćuje. „Iznad
          članarine” je samo informacija; Reelsi se po članarini još ne ograničavaju.
        </p>
      )}
      {failed && (
        <p role="alert" className={styles.error}>
          Naplata se ne može učitati, pa se ovdje ne vide ni uplate koje čekaju provjeru.{" "}
          <button type="button" className={styles.link} onClick={reload}>
            Pokušaj ponovo
          </button>
        </p>
      )}
      {billing && <HeldEvents held={billing.held} resolve={resolve} onResolved={reload} />}
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Vlasnik i djelatnosti</th>
              <th scope="col">Članarina</th>
              <th scope="col">Djelatnosti</th>
              <th scope="col">Iznad članarine</th>
              <th scope="col">Zadnja promjena</th>
              {mode && <th scope="col">Naplata</th>}
              <th scope="col">
                <span className={styles.srOnly}>Promijeni</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const reasons = overPackage(row);
              return (
                <tr key={row.userId} data-admin-anim="rise" style={order(index)}>
                  <td>
                    <b>{row.name}</b>
                    <small className={styles.cellSub}>
                      {row.businessTitles.join(", ")}
                      {row.businesses > row.businessTitles.length
                        ? ` i još ${row.businesses - row.businessTitles.length}`
                        : ""}
                    </small>
                  </td>
                  <td>
                    {row.package ? (
                      <span className={styles.packageName} data-package={row.package}>
                        {packageName(row.package)}
                      </span>
                    ) : (
                      "Bez ograničenja"
                    )}
                  </td>
                  <td>
                    {row.businesses}
                    {row.limit !== null && ` od ${row.limit}`}
                  </td>
                  <td>{reasons.length ? reasons.join(" · ") : "—"}</td>
                  <td>
                    {row.lastChange ? (
                      <>
                        {accountDate(row.lastChange.at)}
                        <small className={styles.cellSub}>
                          {packageName(row.lastChange.previous)} →{" "}
                          {row.package ? packageName(row.package) : "—"}: {row.lastChange.reason}
                        </small>
                      </>
                    ) : (
                      "Bez promjene"
                    )}
                  </td>
                  {mode && <td>{billingCell(billed.get(row.userId))}</td>}
                  <td>{row.package && <AccountPackage id={row.userId} actorId={accountId} />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {data.data && !rows.length && <p className={styles.empty}>Ništa ne odgovara.</p>}
        {data.data?.truncated && (
          <p className={styles.hint}>Prikazano prvih 300 vlasnika; CSV ima iste redove.</p>
        )}
      </div>
    </div>
  );
}
