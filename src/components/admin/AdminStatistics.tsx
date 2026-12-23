"use client";

import Link from "next/link";
import { type ReactNode, useState } from "react";
import { fillTemplate, praise } from "../../lib/admin-messages";
import { adminBusinessPath } from "../../lib/admin-navigation";
import {
  groupDigits,
  type PositiveItem,
  percentChange,
  plainDate,
  readAdminStatistics,
  type AdminStatistics as Statistics,
  type StatisticsPeriod,
  share,
  signedPercent,
  statisticsPeriods,
} from "../../lib/admin-overview";
import { packageIds, packageName } from "../../lib/packages";
import { PanelList, PanelSection, PanelSegment, panel } from "../ui/Panel";
import { AdminHead, AdminState } from "./AdminScreen";
import { useAdminResource } from "./admin-data";
import { BarList, DailyChart, Donut, HourHeatmap } from "./charts";
import styles from "./charts.module.css";
import { type AdminMessage, MessageSheet } from "./MessageSheet";
import numbers from "./numbers.module.css";

/**
 * The platform in numbers for 7, 30 or 90 days, and who deserves a word of praise. Every chart is
 * drawn from database sums; no visitor is named. Searches are not logged, so the chart of towns
 * counts views that came from search, and says so.
 */
export function AdminStatistics({ accountId }: { accountId: string }) {
  const [days, setDays] = useState<StatisticsPeriod>(30);
  const statistics = useAdminResource(
    accountId,
    `/api/admin/statistics?dani=${days}`,
    "statistics",
    readAdminStatistics,
  );
  const data = statistics.data;
  return (
    <>
      <AdminHead>
        <PanelSegment
          label="Period"
          parts={statisticsPeriods.map((value) => ({
            label: `${value} dana`,
            current: days === value,
            onSelect: () => setDays(value),
          }))}
        />
        <a
          href={`/api/admin/statistics?dani=${days}&izvoz=csv`}
          download
          className={`${panel.quiet} ${panel.wide}`}
        >
          Izvezi
        </a>
      </AdminHead>
      <AdminState of={statistics} rows={5} />
      {data && (
        <div className={styles.charts} aria-busy={statistics.loading}>
          <Charts data={data} accountId={accountId} />
        </div>
      )}
    </>
  );
}

function Card({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className={panel.card} aria-label={title}>
      <div>
        <h2 className={panel.cardTitle}>{title}</h2>
        <p className={styles.caption}>{note}</p>
      </div>
      {children}
    </section>
  );
}

function Charts({ data, accountId }: { data: Statistics; accountId: string }) {
  const { days, funnel } = data;
  const registered = data.registrations.reduce((sum, row) => sum + row.count, 0);
  const change = percentChange(registered, data.registrationsPrevious);
  const categoryViews = data.categories.reduce((sum, row) => sum + row.views, 0);
  const booked = share(funnel.bookings, funnel.messageTouches);
  return (
    <>
      <Praise items={data.positive} accountId={accountId} />
      <p className={panel.lead}>
        {plainDate(data.from)} – {plainDate(data.to)} Podaci su bez imena posjetilaca.
      </p>
      <Card
        title="Registracije po danu"
        note={`${groupDigits(registered)} u ${days} dana · ${
          change === null
            ? "prethodni period bez registracija"
            : `${signedPercent(change)} u odnosu na prethodnih ${days} dana`
        }`}
      >
        <DailyChart rows={data.registrations} />
      </Card>
      <div className={panel.halves}>
        <div>
          <Card
            title="Najposjećenije djelatnosti"
            note={`Prvih 10 u ${days} dana, po pregledima profila`}
          >
            <BarList
              numbered
              empty="Nema pregleda u ovom periodu."
              rows={data.top.map((row) => {
                const delta = percentChange(row.views, row.previous);
                return {
                  key: row.businessId,
                  label: <bdi>{row.title}</bdi>,
                  sub: [row.category, row.city].filter(Boolean).join(" · "),
                  value: row.views,
                  note: (
                    <span data-trend={delta === null ? undefined : delta >= 0 ? "up" : "down"}>
                      {delta === null ? "novo" : signedPercent(delta)}
                    </span>
                  ),
                };
              })}
            />
          </Card>
          <Card
            title="Pregledi iz pretrage po gradu"
            note="Pretrage se ne bilježe: ovo su pregledi profila koji su došli iz pretrage"
          >
            <BarList
              empty="Nema pregleda iz pretrage u ovom periodu."
              rows={data.searchByCity.map((row) => ({
                key: row.city,
                label: row.city,
                value: row.views,
              }))}
            />
          </Card>
        </div>
        <div>
          <Card title="Lijevak" note={`Od pregleda do rezervacije, ${days} dana`}>
            <BarList
              empty="Nema podataka."
              rows={[
                { key: "views", label: "Pregled profila", value: funnel.views },
                {
                  key: "touch",
                  label: "Dodir Poruka",
                  value: funnel.messageTouches,
                  note: `${share(funnel.messageTouches, funnel.views) ?? 0} % od pregleda`,
                },
                {
                  key: "booking",
                  label: "Termin, najam ili noćenje",
                  value: funnel.bookings,
                  note: booked === null ? "—" : `${booked} % od dodira`,
                },
              ]}
            />
            <p className={styles.caption}>
              Dodir Poruka je pritisak na dugme, ne poslana poruka. Rezervacija može doći i bez
              njega.
            </p>
          </Card>
          <Card title="Članarine" note="Koliko članova ima koju">
            <Donut
              label={`Članarine: ${packageIds.map((id) => `${packageName(id)} ${data.packages[id]}`).join(", ")}.`}
              parts={packageIds.map((id) => ({
                key: id,
                label:
                  id === "business" ? (
                    <span className={panel.tone} data-tone="gold">
                      {packageName(id)}
                    </span>
                  ) : (
                    packageName(id)
                  ),
                value: data.packages[id],
              }))}
            />
          </Card>
          <Card title="Kategorije" note="Udio u pregledima profila">
            <BarList
              empty="Nema pregleda u ovom periodu."
              rows={data.categories.map((row) => ({
                key: row.name,
                label: row.name,
                value: row.views,
                note: `${share(row.views, categoryViews) ?? 0} %`,
              }))}
            />
          </Card>
        </div>
      </div>
      <Card
        title="Najprometniji sati"
        note="Pregledi profila po danu u sedmici i satu, po sarajevskom vremenu"
      >
        <HourHeatmap cells={data.hours} />
      </Card>
    </>
  );
}

/** "Za čestitku": who leads or grows, each with words prepared for it. */
function Praise({ items, accountId }: { items: PositiveItem[]; accountId: string }) {
  const [message, setMessage] = useState<AdminMessage | null>(null);
  return (
    <PanelSection title="Za čestitku" count={items.length}>
      {items.length > 0 ? (
        <div className={panel.scroll}>
          <table className={panel.table}>
            <thead>
              <tr>
                <th scope="col" style={{ width: "28%" }}>
                  Djelatnost
                </th>
                <th scope="col" data-wide="" style={{ width: "20%" }}>
                  Vlasnik
                </th>
                <th scope="col" data-wide="">
                  Čime se ističe
                </th>
                <th scope="col" style={{ width: "16%" }}>
                  <span className={panel.srOnly}>Radnja</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const { detail, template, values } = praise(item);
                return (
                  <tr key={`${item.kind}-${item.businessId}`}>
                    <td>
                      <Link
                        href={adminBusinessPath(item.businessId)}
                        prefetch={false}
                        className={panel.inline}
                      >
                        <bdi>{item.title}</bdi>
                      </Link>
                      {/* A phone has no room for the columns that say it. */}
                      <span className={panel.narrow}>
                        <span className={numbers.under}>{detail}</span>
                      </span>
                    </td>
                    <td data-wide="">
                      <bdi>{item.ownerName}</bdi>
                    </td>
                    <td data-wide="">{detail}</td>
                    <td>
                      <div className={panel.acts}>
                        <button
                          type="button"
                          className={`${panel.quiet} ${panel.small}`}
                          aria-haspopup="dialog"
                          onClick={() =>
                            setMessage({
                              recipient: item.ownerName,
                              to: { businessId: item.businessId, title: item.title },
                              body: fillTemplate(template, values),
                            })
                          }
                        >
                          Napiši poruku
                          <span className={panel.srOnly}>: {item.ownerName}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <PanelList>
          <p className={panel.empty}>Sada nema djelatnosti koja se posebno ističe.</p>
        </PanelList>
      )}
      <MessageSheet accountId={accountId} message={message} onClose={() => setMessage(null)} />
    </PanelSection>
  );
}
