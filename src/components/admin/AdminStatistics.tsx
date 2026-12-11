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
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { packageIds, packageName } from "../../lib/packages";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { ErrorBox, kit, Pills } from "./AdminKit";
import { useAdminResource } from "./admin-data";
import { CountUp } from "./admin-motion";
import { BarList, ChartTable, DailyChart, dayLabel, HourHeatmap, weekdayShort } from "./charts";
import look from "./stats.module.css";
import tiles from "./today.module.css";

/**
 * Statistika (prototype v5 "statistika"): the platform in numbers for 7, 30 or 90 days. Every
 * chart is drawn from database sums; no visitor is named. Searches are not logged, so the city
 * chart counts views that came from search, and says so.
 */
export function AdminStatistics({ accountId }: { accountId: string }) {
  const t = useT();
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
  const percent = (part: number, whole: number) => share(part, whole) ?? 0;
  const touches = stats ? share(stats.funnel.messageTouches, stats.funnel.views) : null;
  const booked = stats ? share(stats.funnel.bookings, stats.funnel.messageTouches) : null;
  return (
    <div className={look.page}>
      <div className={kit.toolbar}>
        <Pills
          label={t("Period")}
          row
          value={String(days)}
          onChange={(value) => setDays(Number(value) as StatisticsPeriod)}
          items={statisticsPeriods.map((value) => ({
            id: String(value),
            label: t("{n} dana", { n: value }),
          }))}
        />
        <div className={kit.toolbarEnd}>
          <span className={kit.quiet}>
            {stats
              ? `${dayLabel(stats.from)} – ${dayLabel(stats.to)} · ${t("podaci bez imena posjetilaca")}`
              : data.loading
                ? t("Učitavam…")
                : t("podaci bez imena posjetilaca")}
          </span>
          <a className="button" href={`/api/admin/statistics?dani=${days}&izvoz=csv`} download>
            <Icon name="download" />
            {t("Izvezi CSV")}
          </a>
        </div>
      </div>
      {data.error && <ErrorBox text={t(data.error)} onRetry={data.reload} />}
      {!stats && data.loading && !data.error && (
        <div className={`${tiles.numbers} ${look.waiting}`} aria-hidden="true">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className={tiles.number}>
              <span className={kit.skeleton} />
            </div>
          ))}
        </div>
      )}
      {stats && (
        <div key={days}>
          <div className={tiles.numbers}>
            <div className={tiles.number}>
              <span>{t("Registracije")}</span>
              <strong>
                <CountUp value={total} />
              </strong>
              <small>
                {t(
                  bosnianForm(
                    days,
                    msg("zadnji {n} dan"),
                    msg("zadnja {n} dana"),
                    msg("zadnjih {n} dana"),
                  ),
                  { n: days },
                )}
              </small>
            </div>
            <div className={tiles.number}>
              <span>{t("Pregledi profila")}</span>
              <strong>
                <CountUp value={stats.funnel.views} />
              </strong>
              <small>
                {t("{n} dnevno u prosjeku", {
                  n: groupDigits(Math.round(stats.funnel.views / days)),
                })}
              </small>
            </div>
            <div className={tiles.number}>
              <span>{t("Dodir Poruka")}</span>
              <strong>
                <CountUp value={stats.funnel.messageTouches} />
              </strong>
              <small>{touches === null ? "—" : t("{n} % pregleda", { n: touches })}</small>
            </div>
            <div className={tiles.number}>
              <span>{t("Termin, najam ili noćenje")}</span>
              <strong>
                <CountUp value={stats.funnel.bookings} />
              </strong>
              <small>{booked === null ? "—" : t("{n} % dodira Poruka", { n: booked })}</small>
            </div>
          </div>

          <section className={kit.section} aria-labelledby="stat-registracije">
            <div className={kit.sectionHead}>
              <div>
                <h2 id="stat-registracije">{t("Registracije po danu")}</h2>
                <p>
                  {change === null
                    ? t("Prethodni period bez registracija.")
                    : t("{promjena} u odnosu na prethodnih {n} dana", {
                        promjena: signedPercent(change),
                        n: days,
                      })}
                </p>
              </div>
            </div>
            <div className={`${kit.card} ${kit.cardInner}`}>
              <DailyChart
                rows={stats.registrations}
                label={t("Registracije po danu")}
                unit={(count) =>
                  t(
                    bosnianForm(
                      count,
                      msg("registracija"),
                      msg("registracije"),
                      msg("registracija"),
                    ),
                  )
                }
              />
              <ChartTable
                label={t("Registracije po danu")}
                columns={[t("Datum"), t("Registracije")]}
                rows={[...stats.registrations].reverse().map((row) => ({
                  key: row.day,
                  cells: [dayLabel(row.day), groupDigits(row.count)],
                }))}
              />
            </div>
          </section>

          <div className={look.columns}>
            <section aria-labelledby="stat-top">
              <div className={kit.sectionHead}>
                <div>
                  <h2 id="stat-top">{t("Najposjećenije djelatnosti")}</h2>
                  <p>{t("Top 10 · pregledi profila")}</p>
                </div>
              </div>
              <div className={`${kit.card} ${kit.cardInner}`}>
                <BarList
                  numbered
                  empty={t("Nema pregleda u ovom periodu.")}
                  rows={stats.top.map((row) => {
                    const delta = percentChange(row.views, row.previous);
                    return {
                      key: row.businessId,
                      label: <bdi>{row.title}</bdi>,
                      sub: [row.category, row.city].filter(Boolean).join(" · "),
                      value: row.views,
                      note: (
                        <span data-trend={delta === null ? "none" : delta >= 0 ? "up" : "down"}>
                          {delta === null ? t("novo") : signedPercent(delta)}
                        </span>
                      ),
                    };
                  })}
                />
              </div>
            </section>

            <section aria-labelledby="stat-lijevak">
              <div className={kit.sectionHead}>
                <div>
                  <h2 id="stat-lijevak">{t("Lijevak")}</h2>
                  <p>{t("Od pregleda do rezervacije")}</p>
                </div>
              </div>
              <div className={`${kit.card} ${kit.cardInner}`}>
                <BarList
                  empty={t("Nema podataka.")}
                  rows={[
                    { key: "views", label: t("Pregled profila"), value: stats.funnel.views },
                    {
                      key: "touch",
                      label: t("Dodir Poruka"),
                      value: stats.funnel.messageTouches,
                    },
                    {
                      key: "booking",
                      label: t("Termin, najam ili noćenje"),
                      value: stats.funnel.bookings,
                    },
                  ]}
                />
                <p className={`${kit.quiet} ${look.hint}`}>
                  {t(
                    "Dodir Poruka je pritisak na dugme, ne poslana poruka; rezervacija može doći i bez njega.",
                  )}
                </p>
              </div>
            </section>

            <section aria-labelledby="stat-gradovi">
              <div className={kit.sectionHead}>
                <div>
                  <h2 id="stat-gradovi">{t("Pregledi iz pretrage po gradu")}</h2>
                  <p>
                    {t("Pretrage se ne bilježe; ovo su pregledi profila koji su došli iz pretrage")}
                  </p>
                </div>
              </div>
              <div className={`${kit.card} ${kit.cardInner}`}>
                <BarList
                  empty={t("Nema pregleda iz pretrage u ovom periodu.")}
                  rows={stats.searchByCity.map((row) => ({
                    key: row.city,
                    label: <bdi>{row.city}</bdi>,
                    value: row.views,
                  }))}
                />
              </div>
            </section>

            <section aria-labelledby="stat-kategorije">
              <div className={kit.sectionHead}>
                <div>
                  <h2 id="stat-kategorije">{t("Kategorije")}</h2>
                  <p>{t("Udio u pregledima profila")}</p>
                </div>
              </div>
              <div className={`${kit.card} ${kit.cardInner}`}>
                <BarList
                  empty={t("Nema pregleda u ovom periodu.")}
                  rows={stats.categories.map((row) => ({
                    key: row.name,
                    label: <bdi>{row.name}</bdi>,
                    value: row.views,
                    note: `${percent(row.views, categoryTotal)} %`,
                  }))}
                />
              </div>
            </section>

            <section aria-labelledby="stat-clanarine">
              <div className={kit.sectionHead}>
                <div>
                  <h2 id="stat-clanarine">{t("Članarine")}</h2>
                  <p>{t("Članarine se dodjeljuju ručno, naplata je isključena.")}</p>
                </div>
              </div>
              <div className={`${kit.card} ${kit.cardInner}`}>
                <BarList
                  empty={t("Nema podataka.")}
                  rows={packageIds.map((id) => ({
                    key: id,
                    label:
                      id === "business" ? (
                        <span className={kit.business}>{packageName(id)}</span>
                      ) : (
                        packageName(id)
                      ),
                    value: stats.packages[id],
                  }))}
                />
              </div>
            </section>

            <section aria-labelledby="stat-sati">
              <div className={kit.sectionHead}>
                <div>
                  <h2 id="stat-sati">{t("Najprometniji sati")}</h2>
                  <p>{t("Pregledi profila po danu u sedmici i satu, po sarajevskom vremenu")}</p>
                </div>
              </div>
              <div className={`${kit.card} ${kit.cardInner}`}>
                <HourHeatmap cells={stats.hours} />
                <ChartTable
                  label={t("Najprometniji sati")}
                  columns={[t("Dan"), t("Sat"), t("Pregledi")]}
                  rows={[...stats.hours]
                    .filter((cell) => cell.views > 0)
                    .sort((a, b) => b.views - a.views)
                    .map((cell) => ({
                      key: `${cell.weekday}:${cell.hour}`,
                      cells: [
                        t(weekdayShort[cell.weekday - 1] ?? ""),
                        `${cell.hour}–${cell.hour + 1} h`,
                        groupDigits(cell.views),
                      ],
                    }))}
                />
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
