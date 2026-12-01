"use client";

import { useState } from "react";
import {
  groupDigits,
  percentChange,
  readAdminStatistics,
  type StatisticsPeriod,
  share,
  signedPercent,
  statisticsPeriods,
} from "../../lib/admin-overview";
import { packageIds, packageName } from "../../lib/packages";
import { Icon } from "../Icon";
import { useAdminResource } from "./admin-data";
import styles from "./admin-web.module.css";
import { BarList, DailyChart, Donut, HourHeatmap } from "./charts";

const day = (value: string) => {
  const [year, month, date] = value.split("-");
  return `${Number(date)}. ${Number(month)}. ${year}.`;
};

/**
 * The platform in numbers for 7, 30 or 90 days. Every chart is drawn from database sums; no
 * visitor is named. Searches are not logged, so the city chart counts views that came from
 * search, and says so.
 */
export function AdminStatistics({ accountId }: { accountId: string }) {
  const [days, setDays] = useState<StatisticsPeriod>(30);
  const data = useAdminResource(
    accountId,
    `/api/admin/statistics?dani=${days}`,
    "statistics",
    readAdminStatistics,
  );
  const stats = data.data?.days === days ? data.data : null;
  const total = stats?.registrations.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const change = stats ? percentChange(total, stats.registrationsPrevious) : null;
  const categoryTotal = stats?.categories.reduce((sum, row) => sum + row.views, 0) ?? 0;
  return (
    <div className={styles.stack}>
      <div className={styles.boardBar}>
        <p className={styles.boardSummary}>
          {stats ? `${day(stats.from)} – ${day(stats.to)}` : data.loading ? "Učitavam…" : ""} ·
          podaci bez imena posjetilaca
        </p>
        <fieldset className={styles.segmented}>
          <legend className={styles.srOnly}>Period</legend>
          {statisticsPeriods.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={days === value}
              onClick={() => setDays(value)}
            >
              {value} dana
            </button>
          ))}
        </fieldset>
        <a
          className={styles.secondary}
          href={`/api/admin/statistics?dani=${days}&izvoz=csv`}
          download
        >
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
      {stats && (
        <div className={styles.statsGrid} key={days}>
          <section className={`${styles.card} ${styles.wide}`} aria-labelledby="stat-registrations">
            <div className={styles.cardHead}>
              <span>
                <h2 id="stat-registrations" className={styles.cardTitle}>
                  Registracije po danu
                </h2>
                <small>
                  {groupDigits(total)} u {days} dana
                  {change === null
                    ? " · prethodni period bez registracija"
                    : ` · ${signedPercent(change)} u odnosu na prethodnih ${days} dana`}
                </small>
              </span>
            </div>
            <DailyChart rows={stats.registrations} />
          </section>

          <section className={styles.card} aria-labelledby="stat-top">
            <div className={styles.cardHead}>
              <span>
                <h2 id="stat-top" className={styles.cardTitle}>
                  Najposjećenije djelatnosti
                </h2>
                <small>Top 10 u {days} dana · pregledi profila</small>
              </span>
            </div>
            <BarList
              numbered
              empty="Nema pregleda u ovom periodu."
              rows={stats.top.map((row) => {
                const delta = percentChange(row.views, row.previous);
                return {
                  key: row.businessId,
                  label: row.title,
                  sub: [row.category, row.city].filter(Boolean).join(" · "),
                  value: row.views,
                  note: (
                    <span data-trend={delta === null ? "none" : delta >= 0 ? "up" : "down"}>
                      {delta === null ? "novo" : signedPercent(delta)}
                    </span>
                  ),
                };
              })}
            />
          </section>

          <section className={styles.card} aria-labelledby="stat-cities">
            <div className={styles.cardHead}>
              <span>
                <h2 id="stat-cities" className={styles.cardTitle}>
                  Pregledi iz pretrage po gradu
                </h2>
                <small>
                  Pretrage se ne bilježe; ovo su pregledi profila koji su došli iz pretrage
                </small>
              </span>
            </div>
            <BarList
              empty="Nema pregleda iz pretrage u ovom periodu."
              rows={stats.searchByCity.map((row) => ({
                key: row.city,
                label: row.city,
                value: row.views,
              }))}
            />
          </section>

          <section className={styles.card} aria-labelledby="stat-categories">
            <div className={styles.cardHead}>
              <span>
                <h2 id="stat-categories" className={styles.cardTitle}>
                  Kategorije
                </h2>
                <small>Udio u pregledima profila</small>
              </span>
            </div>
            <BarList
              empty="Nema pregleda u ovom periodu."
              rows={stats.categories.map((row) => ({
                key: row.name,
                label: row.name,
                value: row.views,
                note: `${share(row.views, categoryTotal) ?? 0} %`,
              }))}
            />
          </section>

          <section className={styles.card} aria-labelledby="stat-funnel">
            <div className={styles.cardHead}>
              <span>
                <h2 id="stat-funnel" className={styles.cardTitle}>
                  Lijevak
                </h2>
                <small>{days} dana · od pregleda do rezervacije</small>
              </span>
            </div>
            <BarList
              empty="Nema podataka."
              rows={[
                { key: "views", label: "Pregled profila", value: stats.funnel.views },
                {
                  key: "touch",
                  label: "Dodir Poruka",
                  value: stats.funnel.messageTouches,
                  note: `${share(stats.funnel.messageTouches, stats.funnel.views) ?? 0} % od pregleda`,
                },
                {
                  key: "booking",
                  label: "Termin, najam ili noćenje",
                  value: stats.funnel.bookings,
                  note:
                    share(stats.funnel.bookings, stats.funnel.messageTouches) === null
                      ? "—"
                      : `${share(stats.funnel.bookings, stats.funnel.messageTouches)} % od dodira`,
                },
              ]}
            />
            <p className={styles.hint}>
              Dodir Poruka je pritisak na dugme, ne poslana poruka; rezervacija može doći i bez
              njega.
            </p>
          </section>

          <section className={styles.card} aria-labelledby="stat-packages">
            <div className={styles.cardHead}>
              <span>
                <h2 id="stat-packages" className={styles.cardTitle}>
                  Članarine
                </h2>
                <small>Vlasnici djelatnosti · ručna dodjela, naplata isključena</small>
              </span>
            </div>
            <Donut
              label={`Članarine: ${packageIds.map((id) => `${packageName(id)} ${stats.packages[id]}`).join(", ")}.`}
              parts={packageIds.map((id) => ({
                key: id,
                label: (
                  <span className={styles.packageName} data-package={id}>
                    {packageName(id)}
                  </span>
                ),
                value: stats.packages[id],
              }))}
            />
          </section>

          <section className={`${styles.card} ${styles.wide}`} aria-labelledby="stat-hours">
            <div className={styles.cardHead}>
              <span>
                <h2 id="stat-hours" className={styles.cardTitle}>
                  Najprometniji sati
                </h2>
                <small>Pregledi profila po danu u sedmici i satu, po sarajevskom vremenu</small>
              </span>
            </div>
            <HourHeatmap cells={stats.hours} />
          </section>
        </div>
      )}
    </div>
  );
}
