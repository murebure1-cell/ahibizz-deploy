"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import {
  type AccountAnalytics,
  type AnalyticsPeriod,
  analyticsPath,
  analyticsPeriods,
} from "../../lib/account-analytics";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { membershipPath, packageName } from "../../lib/packages";
import { ChartTable, DailyChart, dayLabel } from "../admin/charts";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { MembershipTitle } from "../membership/MembershipTitle";
import styles from "./analytics.module.css";
import { SubScreen } from "./SubScreen";

const weekdays = [
  msg("ponedjeljak"),
  msg("utorak"),
  msg("srijeda"),
  msg("četvrtak"),
  msg("petak"),
  msg("subota"),
  msg("nedjelja"),
];
const numbers = new Intl.NumberFormat("de-DE");
const slot = "{name}";

function change(now: number, before: number) {
  if (before === 0) return null;
  return Math.round(((now - before) / before) * 100);
}

/** What a higher membership adds, as drawn ("zakljucano"): a dashed card and the way to it. */
function Locked({
  from,
  title,
  text,
}: {
  from: "startup" | "business";
  title: string;
  text: string;
}) {
  const t = useT();
  const [before, after = ""] = t("Od članarine {name}", { name: slot }).split(slot);
  return (
    <div className={styles.locked}>
      <Icon name="lock" aria-hidden="true" />
      <strong>{title}</strong>
      <p>{text}</p>
      <p>
        {before}
        <span className={from === "business" ? styles.business : undefined}>
          {packageName(from)}
        </span>
        {after}
      </p>
      <Link className={styles.textLink} href={membershipPath}>
        {t("Pogledaj članarine")}
      </Link>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Label and number on one line, the bar under them only shows the size ("trake-lista"). */
function Bars({ rows }: { rows: { key: string; label: string; value: number; text: string }[] }) {
  const top = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className={styles.bars}>
      {rows.map((row, index) => (
        <li key={row.key}>
          <span>{row.label}</span>
          <b>{row.text}</b>
          <i aria-hidden="true">
            <span
              data-admin-anim="bar-x"
              style={
                {
                  "--w": row.value ? `${Math.max(2, (row.value / top) * 100)}%` : "0%",
                  "--i": index,
                } as CSSProperties
              }
            />
          </i>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Analitika" as drawn in the fifth version (prototype "analitika"): the businesses and the
 * period as pills, the two totals, the days, the taps and the sources, as far as the membership
 * goes. Every number comes from the server; nothing is drawn as an example.
 */
export function AnalyticsScreen({
  accountId,
  business,
  days,
}: {
  accountId: string;
  business: string | null;
  days: AnalyticsPeriod;
}) {
  const t = useT();
  const router = useRouter();
  const [data, setData] = useState<AccountAnalytics | null>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    const params = new URLSearchParams({ dana: String(days) });
    if (business) params.set("djelatnost", business);
    fetch(`/api/account/analytics?${params}`, {
      cache: "no-store",
      signal: controller.signal,
      headers: { "X-AhiBizz-Account-ID": accountId },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`analytics_${response.status}`);
        setData((await response.json()) as AccountAnalytics);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [accountId, business, days]);

  const full = data !== null && (data.package === null || data.package === "business");
  const detailed = full || data?.package === "startup";
  const totalSources = data?.sources ? Object.values(data.sources).reduce((a, b) => a + b, 0) : 0;
  const touchesNow = data?.touches ? Object.values(data.touches).reduce((a, b) => a + b, 0) : 0;
  const empty = data !== null && data.profileViews === 0 && data.businessViews === 0;
  const period = t("{n} dana", { n: days });
  const csv = `/api/account/analytics?${new URLSearchParams({
    ...(business ? { djelatnost: business } : {}),
    dana: String(days),
    izvoz: "csv",
  })}`;
  const insights: { icon: IconName; text: string }[] = [];
  if (data?.peak)
    insights.push({
      icon: "clock",
      text: t("Najviše pregleda: {day}, od {from} do {to} h", {
        day: t(weekdays[data.peak.weekday - 1] ?? ""),
        from: data.peak.hour,
        to: (data.peak.hour + 1) % 24,
      }),
    });
  const touchChange = data?.previous ? change(touchesNow, data.previous.touches) : null;
  if (touchChange !== null)
    insights.push({
      icon: "chart",
      text:
        touchChange >= 0
          ? t("Dodira je {n} % više nego u prošlom periodu", { n: touchChange })
          : t("Dodira je {n} % manje nego u prošlom periodu", { n: -touchChange }),
    });
  const chosen = data?.businesses.find((item) => item.id === business);
  const go = (next: string | null, nextDays: AnalyticsPeriod) =>
    router.replace(analyticsPath(next, nextDays), { scroll: false });

  return (
    <SubScreen
      title={t("Analitika")}
      intro={
        <>
          {chosen ? chosen.title : t("Sve djelatnosti")}
          {data?.package && (
            <>
              {" · "}
              <MembershipTitle pack={data.package} />
            </>
          )}
        </>
      }
      backHref="/nalog"
      hidesTabBar={false}
    >
      <div className={styles.screen}>
        {data && data.businesses.length > 1 && (
          <fieldset className={styles.pills} aria-label={t("Djelatnost")}>
            {[{ id: null, title: t("Sve djelatnosti") }, ...data.businesses].map((item) => (
              <button
                key={item.id ?? "sve"}
                type="button"
                aria-pressed={item.id === business}
                onClick={() => go(item.id, days)}
              >
                {item.title}
              </button>
            ))}
          </fieldset>
        )}
        <fieldset className={styles.pills} aria-label={t("Period")}>
          {analyticsPeriods.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === days}
              onClick={() => go(business, value)}
            >
              {t("{n} dana", { n: value })}
            </button>
          ))}
        </fieldset>
        {failed && (
          <p role="alert" className={styles.note}>
            {t("Podaci trenutno nisu dostupni.")}
          </p>
        )}
        {!data && !failed && (
          <output className={styles.totals} aria-busy="true" aria-label={t("Učitavanje")}>
            <span className={`ui-skeleton ${styles.skeleton}`} />
            <span className={`ui-skeleton ${styles.skeleton}`} />
          </output>
        )}
        {data && empty && (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Icon name="chart" aria-hidden="true" />
            </span>
            <h2>{t("Još nema pregleda")}</h2>
            <p>
              {t(
                "Brojke se pojave kad ljudi otvore tvoju djelatnost. Prvi pregledi stižu nakon objave.",
              )}
            </p>
          </div>
        )}
        {data && !empty && (
          <>
            <div className={styles.totals}>
              {(
                [
                  ["businessViews", t("Pregledi djelatnosti")],
                  ["profileViews", t("Pregledi profila")],
                ] as const
              ).map(([key, label]) => {
                const value = data[key];
                const delta = data.previous ? change(value, data.previous[key]) : null;
                return (
                  <div key={key}>
                    <strong>{numbers.format(value)}</strong>
                    <span>
                      {label} · {period}
                    </span>
                    {delta !== null && (
                      <small data-down={delta < 0 || undefined}>
                        {delta >= 0
                          ? t("+{n} % prema prošlom periodu", { n: delta })
                          : t("−{n} % prema prošlom periodu", { n: -delta })}
                      </small>
                    )}
                  </div>
                );
              })}
            </div>
            {detailed && data.daily ? (
              <Section title={t("Po danima")}>
                <DailyChart
                  rows={data.daily.map((row) => ({ day: row.day, count: row.views }))}
                  label={t("Pregledi po danima")}
                  unit={(count) =>
                    t(bosnianForm(count, msg("pregled"), msg("pregleda"), msg("pregleda")))
                  }
                />
                <ChartTable
                  label={t("Pregledi po danima")}
                  columns={[t("Dan"), t("Pregledi")]}
                  rows={[...data.daily].reverse().map((row) => ({
                    key: row.day,
                    cells: [dayLabel(row.day), numbers.format(row.views)],
                  }))}
                />
              </Section>
            ) : (
              <Locked
                from="startup"
                title={t("Po danima i odakle ljudi dolaze")}
                text={t(
                  "Pregledi po danima, dodiri na poziv, poruku i mapu, i odakle ljudi dolaze.",
                )}
              />
            )}
            {detailed && data.touches && (
              <Section title={t("Dodiri")}>
                <p className={styles.note}>
                  {t("Koliko puta su ljudi dodirnuli dugme na tvojoj djelatnosti")}
                </p>
                <Bars
                  rows={(
                    [
                      ["call", t("Poziv")],
                      ["message", t("Poruka")],
                      ["map", t("Mapa")],
                    ] as const
                  ).map(([key, label]) => {
                    const value = data.touches?.[key] ?? 0;
                    return { key, label, value, text: numbers.format(value) };
                  })}
                />
              </Section>
            )}
            {detailed && data.sources && (
              <Section title={t("Odakle dolaze")}>
                <Bars
                  rows={(
                    [
                      ["search", t("Pretraga")],
                      ["category", t("Kategorija")],
                      ["map", t("Mapa")],
                      ["other", t("Ostalo")],
                    ] as const
                  ).map(([key, label]) => {
                    const value = data.sources?.[key] ?? 0;
                    const share = totalSources ? Math.round((value / totalSources) * 100) : 0;
                    return { key, label, value: share, text: `${share} %` };
                  })}
                />
              </Section>
            )}
            {full ? (
              <>
                <Section title={t("Uvidi")}>
                  {insights.length > 0 ? (
                    <ul className={styles.insights}>
                      {insights.map((item) => (
                        <li key={item.text}>
                          <Icon name={item.icon} aria-hidden="true" />
                          {item.text}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.note}>
                      {t("Uvidi se pojavljuju kad se skupi dovoljno pregleda.")}
                    </p>
                  )}
                </Section>
                <a className={styles.export} href={csv} download>
                  <Icon name="download" aria-hidden="true" />
                  {t("Izvezi podatke")}
                </a>
              </>
            ) : (
              <Locked
                from="business"
                title={t("Uvidi, poređenje i izvoz")}
                text={t("Uvidi po satima, poređenje s prošlim periodom i izvoz.")}
              />
            )}
          </>
        )}
      </div>
    </SubScreen>
  );
}
