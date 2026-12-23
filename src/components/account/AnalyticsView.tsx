"use client";

import Link from "next/link";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import {
  type AccountAnalytics,
  type AnalyticsPart,
  type AnalyticsPeriod,
  type AnalyticsSource,
  type AnalyticsTouch,
  analyticsChange,
  barTones,
  shownPeriods,
} from "../../lib/account-analytics";
import { agoText } from "../../lib/account-home";
import { accountSectionPath } from "../../lib/account-return";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { barDay } from "../../lib/display-date";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { localNumber } from "../../lib/number-format";
import { useI18n } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import {
  phFullBasket,
  phFullBed,
  phFullCar,
  phFullChatCircleDots,
  phFullClock,
  phFullCrownSimple,
  phFullEye,
  phFullForkKnife,
  phFullGlobeHemisphereWest,
  phFullImage,
  phFullPath,
  phFullPhone,
  phFullSealCheck,
  phFullStar,
  phFullUser,
  phFullWarningCircle,
  phFullWrench,
} from "../ph-full-icons";
import { type PhIconData, phCaretRight, phDownloadSimple, phLockSimple } from "../ph-icons";
import { Ph } from "../ui/Panel";
import { NoBusiness } from "../ui/Rows";
import { useToast } from "../ui/Toast";
import styles from "./analytics.module.css";

type Metric = "view" | AnalyticsTouch;
/** What each number is called, what it says, and what it says while it is zero. */
const metrics: Record<Metric, { name: string; icon: PhIconData; says: string; none: string }> = {
  view: {
    name: msg("Pregledi"),
    icon: phFullEye,
    says: msg("puta su ljudi otvorili tvoju djelatnost"),
    none: msg("Još niko nije otvorio tvoju djelatnost u ovom periodu."),
  },
  call: {
    name: msg("Pozivi"),
    icon: phFullPhone,
    says: msg("puta su kliknuli na Pozovi"),
    none: msg("Još nije bilo poziva"),
  },
  message: {
    name: msg("Poruke"),
    icon: phFullChatCircleDots,
    says: msg("puta su kliknuli na Poruku"),
    none: msg("Još nije bilo poruka"),
  },
  map: {
    name: msg("Upute"),
    icon: phFullPath,
    says: msg("puta su tražili put do tebe"),
    none: msg("Još niko nije tražio put"),
  },
  web: {
    name: msg("Web stranica"),
    icon: phFullGlobeHemisphereWest,
    says: msg("puta su otvorili tvoju web stranicu"),
    none: msg("Još niko je nije otvorio"),
  },
};
const parts: Record<AnalyticsPart, { name: string; icon: PhIconData; colour: string }> = {
  gallery: { name: msg("Galerija slika"), icon: phFullImage, colour: "#4a8cf5" },
  menu: { name: msg("Jelovnik"), icon: phFullForkKnife, colour: "#d9702b" },
  products: { name: msg("Proizvodi"), icon: phFullBasket, colour: "#db4f8c" },
  services: { name: msg("Termini"), icon: phFullWrench, colour: "#9b7bf0" },
  vehicles: { name: msg("Automobili"), icon: phFullCar, colour: "#4a8cf5" },
  rooms: { name: msg("Smještaj"), icon: phFullBed, colour: "#9b7bf0" },
  meat: { name: msg("Porijeklo mesa"), icon: phFullSealCheck, colour: "#22a873" },
  reviews: { name: msg("Recenzije"), icon: phFullStar, colour: "#d9962a" },
};
const sources: [AnalyticsSource, string, string][] = [
  ["search", msg("Pretraga"), "#22a873"],
  ["map", msg("Mapa"), "#4a8cf5"],
  ["sponsored", msg("Plaćeno mjesto"), "#d9702b"],
  ["reels", msg("Reels"), "#9b7bf0"],
  ["category", msg("Kategorija"), "#db4f8c"],
  ["other", msg("Ostalo"), "#6d7885"],
];
const shortDays = [
  msg("Pon"),
  msg("Uto"),
  msg("Sri"),
  msg("Čet"),
  msg("Pet"),
  msg("Sub"),
  msg("Ned"),
];
/** Whole sentences: the days change their form inside them. */
const busiest = [
  msg("Najviše te traže ponedjeljkom od {from} do {to} h"),
  msg("Najviše te traže utorkom od {from} do {to} h"),
  msg("Najviše te traže srijedom od {from} do {to} h"),
  msg("Najviše te traže četvrtkom od {from} do {to} h"),
  msg("Najviše te traže petkom od {from} do {to} h"),
  msg("Najviše te traže subotom od {from} do {to} h"),
  msg("Najviše te traže nedjeljom od {from} do {to} h"),
];
const records = [
  msg("Ponedjeljak je oborio rekord"),
  msg("Utorak je oborio rekord"),
  msg("Srijeda je oborila rekord"),
  msg("Četvrtak je oborio rekord"),
  msg("Petak je oborio rekord"),
  msg("Subota je oborila rekord"),
  msg("Nedjelja je oborila rekord"),
];
const dayMs = 86_400_000;
const sum = (values: readonly number[]) => values.reduce((all, value) => all + value, 0);
const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

/** A number whose digits roll into place, once, when it appears. */
function Roll({ text, start = 0 }: { text: string; start?: number }) {
  return (
    <span className={styles.roll}>
      <span className={styles.srOnly}>{text}</span>
      {[...text].map((sign, index) =>
        /\d/.test(sign) ? (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a digit is its place in the number.
            key={`${index}${sign}`}
            aria-hidden="true"
            className={styles.digit}
            style={{
              transform: `translateY(-${Number(sign) * 10}%)`,
              ...delay(start + index * 70),
            }}
          >
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
              <span key={digit}>{digit}</span>
            ))}
          </span>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: a sign is its place in the number.
          <span key={`${index}${sign}`} aria-hidden="true">
            {sign}
          </span>
        ),
      )}
    </span>
  );
}

function Change({ value }: { value: number | null }) {
  const { t } = useI18n();
  if (!value) return null;
  return (
    <span className={styles.change} data-down={value < 0 || undefined}>
      <span className={styles.srOnly}>
        {value < 0
          ? t("{n} % manje nego prije", { n: -value })
          : t("{n} % više nego prije", { n: value })}
      </span>
      <svg aria-hidden="true" width="13" height="13" viewBox="0 0 12 12" fill="currentColor">
        <path d="M6 1.2 11 7H7.800v3.800H4.200V7H1z" />
      </svg>
      <span aria-hidden="true">{Math.abs(value)} %</span>
    </span>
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

function Bars({ data, metric }: { data: AccountAnalytics; metric: Metric }) {
  const { t, locale } = useI18n();
  const { chart } = data;
  if (!chart) return null;
  const values = chart[metric];
  const { most, average, record, tones } = barTones(values, chart.unit);
  const day = (index: number) =>
    chart.unit === "day" && index === values.length - 1
      ? t("danas")
      : barDay(chart.from[index] ?? "", chart.unit, locale);
  const axis = [...new Set([0, 1, 2, 3].map((n) => Math.round((n * (values.length - 1)) / 3)))];
  return (
    <div className={styles.chart}>
      <div className={styles.crown} style={{ left: `${((record + 0.5) / values.length) * 100}%` }}>
        <Ph icon={phFullCrownSimple} size={18} />
        <span>{localNumber(locale, most)}</span>
      </div>
      <ul
        className={styles.bars}
        aria-label={t("{name} po danima, najviše {count}", {
          name: t(metrics[metric].name),
          count: most,
        })}
      >
        {values.map((value, index) => {
          const tone = tones[index];
          const label = `${day(index)}: ${localNumber(locale, value)}`;
          return (
            <li
              key={chart.from[index]}
              data-tone={metric === "view" || tone !== "weak" ? tone : "good"}
              title={label}
              style={{
                height: `${Math.max(3, (value / most) * 100)}%`,
                ...delay(index === record ? 900 : 120 + index * 20),
              }}
            >
              <span className={styles.srOnly}>{label}</span>
            </li>
          );
        })}
      </ul>
      {metric === "view" && (
        <div
          className={styles.average}
          aria-hidden="true"
          style={{ bottom: `calc(24px + (100% - 66px) * ${(average / most).toFixed(4)})` }}
        />
      )}
      <div className={styles.axis} aria-hidden="true">
        {axis.map((index) => (
          <span key={index}>{day(index)}</span>
        ))}
      </div>
    </div>
  );
}

function Note({
  tone,
  icon,
  title,
  text,
  children,
}: {
  tone: "red" | "amber" | "gold" | "blue";
  icon: PhIconData;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className={styles.note} data-tone={tone}>
      <Ph icon={icon} size={26} />
      <div>
        <strong>{title}</strong>
        <span>{text}</span>
        {children}
      </div>
    </div>
  );
}

/** The three steps as one narrowing stream; the root keeps a small share visible. */
function Funnel({ steps }: { steps: { value: number; label: string }[] }) {
  const { t, locale } = useI18n();
  const all = steps[0]?.value ?? 0;
  if (all === 0) return null;
  const [a, b, c] = steps.map(({ value }) => 69 * Math.max(0.09, Math.sqrt(value / all)));
  const shape = (scale: number) => {
    const [x, y, z] = [(a ?? 0) * scale, (b ?? 0) * scale, (c ?? 0) * scale];
    return `M0 ${75 - x}C70 ${75 - x} 78 ${75 - y} 128 ${75 - y}S196 ${75 - z} 240 ${75 - z}H358V${75 + z}H240C196 ${75 + z} 178 ${75 + y} 128 ${75 + y}S70 ${75 + x} 0 ${75 + x}z`;
  };
  return (
    <Section title={t("Od pregleda do gosta")}>
      <div className={`${styles.card} ${styles.funnel}`}>
        <svg
          className={styles.wipe}
          viewBox="0 0 358 150"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="analytics-funnel">
              <stop offset="0" stopColor="#22a873" />
              <stop offset=".45" stopColor="#2f9bd0" />
              <stop offset=".75" stopColor="#7a62ee" />
              <stop offset="1" stopColor="#db4f8c" />
            </linearGradient>
          </defs>
          <path d={shape(1)} fill="url(#analytics-funnel)" opacity=".35" />
          <path d={shape(0.74)} fill="url(#analytics-funnel)" />
        </svg>
        <div className={styles.steps}>
          {steps.map(({ value, label }, index) => (
            <div key={label}>
              <strong>{localNumber(locale, value)}</strong>
              <span>{label}</span>
              {index > 0 && (
                <em>{t("{n} od 100", { n: Math.min(100, Math.round((value / all) * 100)) })}</em>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}

/** Seven days by eight blocks of three hours, so the whole day is on the map. */
function HeatMap({ data }: { data: AccountAnalytics }) {
  const { t } = useI18n();
  if (!data.hours?.length || !data.peak) return null;
  const cells = shortDays.map(() => new Array<number>(8).fill(0));
  for (const { weekday, hour, views } of data.hours) {
    const row = cells[weekday - 1];
    const block = Math.floor(hour / 3);
    if (row) row[block] = (row[block] ?? 0) + views;
  }
  const most = Math.max(...cells.flat());
  return (
    <Section title={t("Kad te traže")}>
      <div className={styles.card}>
        <strong className={styles.lead}>
          {t(busiest[data.peak.weekday - 1] ?? "", {
            from: data.peak.hour,
            to: (data.peak.hour + 1) % 24,
          })}
        </strong>
        <p>{t("Tada objavi reel ili akciju, najviše ljudi gleda.")}</p>
        <table className={styles.heat}>
          <caption className={styles.srOnly}>{t("Pregledi po danima i satima")}</caption>
          <tbody>
            {cells.map((row, day) => (
              <tr key={shortDays[day]}>
                <th scope="row">{t(shortDays[day] ?? "")}</th>
                {row.map((value, block) => (
                  <td
                    // biome-ignore lint/suspicious/noArrayIndexKey: a block of hours is its place.
                    key={block}
                    title={`${block * 3}–${block * 3 + 3} h: ${value}`}
                    data-heat={value === 0 ? 0 : value === most ? 5 : Math.ceil((value / most) * 4)}
                    style={delay((day + block) * 35)}
                  >
                    <span className={styles.srOnly}>{value}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot aria-hidden="true">
            <tr>
              <th />
              {cells[0]?.map((_, block) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a block of hours is its place.
                <td key={block}>{block * 3} h</td>
              ))}
            </tr>
          </tfoot>
        </table>
        <div className={styles.scale} aria-hidden="true">
          <span>{t("manje")}</span>
          <i />
          <span>{t("više")}</span>
        </div>
      </div>
    </Section>
  );
}

function Sparkline({ values }: { values: readonly number[] }) {
  const most = Math.max(...values);
  if (values.length < 2 || most === 0) return null;
  const points = values
    .map((value, index) => `${(index / (values.length - 1)) * 82 + 2},${29 - (value / most) * 26}`)
    .join(" ");
  return (
    <svg className={styles.wipe} width="86" height="32" viewBox="0 0 86 32" aria-hidden="true">
      <polyline
        points={points}
        fill="none"
        stroke="var(--ui-accent)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * "Analitika" (the owner's drawings of 2026-12-23), the same on the profile's tab and on
 * /nalog/analitika: one large number with its bars, four coloured tiles that change it, then
 * what the numbers say. What a membership does not include arrives as null and is left out.
 */
export function AnalyticsView({
  accountId,
  photo = null,
  initialBusiness = null,
  initialDays = 30,
}: {
  accountId: string;
  /** The person's picture beside "Tvoj profil". */
  photo?: string | null;
  initialBusiness?: string | null;
  initialDays?: AnalyticsPeriod;
}) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const [business, setBusiness] = useState(initialBusiness);
  const [days, setDays] = useState<AnalyticsPeriod>(initialDays);
  const [metric, setMetric] = useState<Metric>("view");
  const [data, setData] = useState<AccountAnalytics | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a retry repeats the same read.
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
        const next = (await response.json()) as AccountAnalytics;
        if (!controller.signal.aborted) setData(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [accountId, business, days, attempt]);

  if (failed)
    return (
      <p role="alert" className={styles.failure}>
        {t("Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.")}{" "}
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>
          {t("Pokušaj ponovo")}
        </button>
      </p>
    );
  if (!data) return <LoadingSkeleton label={t("Učitavanje…")} />;

  if (data.package !== null && data.businesses.length === 0)
    return (
      <NoBusiness
        title={t("Još nemaš djelatnost")}
        text={t(
          "Analitika broji preglede i dodire tvojih djelatnosti. Objavi djelatnost i brojke se pojavljuju ovdje.",
        )}
        action={t("Objavi djelatnost")}
      />
    );
  const number = (value: number) => localNumber(locale, value);
  const period = (value: number) => (value === 365 ? t("12 mjeseci") : t("{n} dana", { n: value }));
  const full = data.previous !== null;
  const touches = (["call", "message", "map", "web"] as const).filter(
    (kind) => data.touches[kind] !== undefined,
  );
  const shown = data.chart ? metric : "view";
  const count = (kind: Metric) =>
    kind === "view" ? data.businessViews : (data.touches[kind] ?? 0);
  const before = (kind: Metric) =>
    data.previous && (kind === "view" ? data.previous.businessViews : data.previous.byTouch[kind]);
  const change = (kind: Metric) => {
    const earlier = before(kind);
    return earlier === null ? null : analyticsChange(count(kind), earlier);
  };
  const look = metrics[shown];
  const lately =
    shown === "view" && data.days > 7 && data.week && data.week.now > 0 && change("view") === null
      ? data.week
      : null;
  const one =
    data.business ?? (data.businesses.length === 1 ? (data.businesses[0]?.id ?? null) : null);
  const { record, peak } = data;
  const recordAge = record ? Math.floor((Date.now() - Date.parse(record.day)) / dayMs) : null;
  const share = async () => {
    if (!record || !one) return;
    const url = new URL(`/djelatnosti/${one}`, window.location.origin).href;
    const text = t("{count} pregleda u jednom danu na AhiBizzu.", { count: number(record.views) });
    try {
      if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        toast(t("Link je kopiran."));
      }
    } catch {
      // Closed or refused by the device: nothing was shared.
    }
  };
  const directions = change("map");
  const attention = full && (
    <>
      {data.waiting && (
        <Note
          tone="red"
          icon={phFullWarningCircle}
          title={t(
            bosnianForm(
              data.waiting.count,
              msg("{count} razgovor čeka odgovor"),
              msg("{count} razgovora čekaju odgovor"),
              msg("{count} razgovora čeka odgovor"),
            ),
            { count: data.waiting.count },
          )}
          text={t("Najstarija poruka: {when}", {
            when: agoText(data.waiting.since, new Date(), locale, t),
          })}
        >
          <Link href={accountSectionPath("messages")} prefetch={false}>
            {t("Odgovori")}
          </Link>
        </Note>
      )}
      {directions !== null && directions < 0 && (before("map") ?? 0) >= 5 && (
        <Note
          tone="amber"
          icon={phFullPath}
          title={t("Upute su pale {n} %", { n: -directions })}
          text={t("Provjeri da li je tačka na mapi tačno na ulazu.")}
        >
          <Link href={accountShortcuts.businesses} prefetch={false}>
            {t("Provjeri lokaciju")}
          </Link>
        </Note>
      )}
    </>
  );
  const facts = (
    <>
      {record && record.views > 1 && recordAge !== null && recordAge < days && (
        <Note
          tone="gold"
          icon={phFullCrownSimple}
          title={
            recordAge < 7
              ? t(records[(new Date(`${record.day}T12:00:00Z`).getUTCDay() + 6) % 7] ?? "")
              : t("Rekord je bio {day}", { day: barDay(record.day, "day", locale) })
          }
          text={t("{count} pregleda u jednom danu.", { count: number(record.views) })}
        >
          {one && (
            <button type="button" onClick={() => void share()}>
              {t("Podijeli rekord")}
            </button>
          )}
        </Note>
      )}
      {peak && (
        <Note
          tone="blue"
          icon={phFullClock}
          title={t(busiest[peak.weekday - 1] ?? "", {
            from: peak.hour,
            to: (peak.hour + 1) % 24,
          })}
          text={t("Tada objavi reel ili akciju.")}
        >
          <Link href={accountShortcuts.manageReels} prefetch={false}>
            {t("Objavi reel")}
          </Link>
        </Note>
      )}
    </>
  );
  const fromAll = data.sources ? sum(Object.values(data.sources)) : 0;
  const mostPart = Math.max(1, ...(data.parts ?? []).map((row) => row.views));
  const mostCity = Math.max(1, ...(data.cities ?? []).map((row) => row.views));
  const profileChange = data.previous
    ? analyticsChange(data.profileViews, data.previous.profileViews)
    : null;
  const csv = `/api/account/analytics?${new URLSearchParams({
    ...(business ? { djelatnost: business } : {}),
    dana: String(days),
    izvoz: "csv",
  })}`;

  return (
    <div className={styles.view} data-design="analytics">
      <div className={styles.pickers}>
        <fieldset className={styles.period}>
          <legend className={styles.srOnly}>{t("Period")}</legend>
          {shownPeriods.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={days === value}
              onClick={() => setDays(value)}
            >
              {period(value)}
            </button>
          ))}
        </fieldset>
        {data.businesses.length > 1 && (
          <select
            aria-label={t("Djelatnost")}
            value={business ?? ""}
            onChange={(event) => setBusiness(event.target.value || null)}
          >
            <option value="">{t("Sve djelatnosti")}</option>
            {data.businesses.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* A new number or period plays its entrance again. */}
      <section
        key={`${shown}${data.days}${data.business}`}
        className={styles.hero}
        data-metric={shown}
      >
        <header>
          <Ph icon={look.icon} />
          <h2>{t(look.name)}</h2>
          <span>{period(data.days)}</span>
        </header>
        <div className={styles.total}>
          <Roll text={number(count(shown))} start={120} />
          <Change value={change(shown)} />
          {lately && (
            <span className={styles.lately}>
              <Change value={analyticsChange(lately.now, lately.before)} />
              {t("{n} u zadnjih 7 dana", { n: number(lately.now) })}
            </span>
          )}
        </div>
        <p>{count(shown) === 0 ? t(look.none) : t(look.says)}</p>
        {data.chart
          ? count(shown) > 0 && <Bars data={data} metric={shown} />
          : data.package === "basic" && (
              <p className={styles.locked}>
                <Ph icon={phLockSimple} size={20} />
                {t("Dani, rekordi i odakle dolaze vide se uz članarinu Startup.")}
              </p>
            )}
        {data.chart?.unit === "day" && shown === "view" && count("view") > 0 && (
          <ul className={styles.legend}>
            <li data-key="record">{t("rekord")}</li>
            <li data-key="good">{t("dobar dan")}</li>
            <li data-key="weak">{t("slab dan")}</li>
            <li data-key="average">{t("prosjek")}</li>
          </ul>
        )}
      </section>

      <div className={styles.tiles} data-count={touches.length}>
        {touches.map((kind, index) => {
          const value = count(kind);
          const trend = data.trend[kind] ?? [];
          const most = Math.max(1, ...trend);
          return (
            <button
              key={kind}
              type="button"
              className={styles.tile}
              data-metric={kind}
              aria-pressed={shown === kind}
              disabled={!data.chart}
              style={delay(index * 70)}
              onClick={() => setMetric(shown === kind ? "view" : kind)}
            >
              <span className={styles.tileName}>
                <Ph icon={metrics[kind].icon} size={20} />
                {t(metrics[kind].name)}
              </span>
              <span className={styles.tileCount}>
                <Roll text={number(value)} start={250 + index * 90} />
                <Change value={change(kind)} />
              </span>
              {value === 0 ? (
                <span className={styles.tileNone}>{t(metrics[kind].none)}</span>
              ) : (
                <span className={styles.tileBars} aria-hidden="true">
                  {trend.map((step, place) => (
                    <i
                      // biome-ignore lint/suspicious/noArrayIndexKey: a step is its place.
                      key={place}
                      data-most={step === most || undefined}
                      style={{
                        height: `${Math.max(10, (step / most) * 100)}%`,
                        ...delay(350 + index * 70 + place * 25),
                      }}
                    />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className={styles.notes}>
        {attention}
        {data.chart && facts}
      </div>

      <Link
        href={`/ljudi/${encodeURIComponent(accountId)}`}
        prefetch={false}
        className={styles.mine}
      >
        {photo ? (
          // biome-ignore lint/performance/noImgElement: the small private copy of the own photo.
          <img src={photo} alt="" />
        ) : (
          <Ph icon={phFullUser} size={30} />
        )}
        <span>
          <strong>{t("Tvoj profil")}</strong>
          {t(
            bosnianForm(
              data.profileViews,
              msg("{count} pregled"),
              msg("{count} pregleda"),
              msg("{count} pregleda"),
            ),
            { count: number(data.profileViews) },
          )}
        </span>
        <Sparkline values={data.trend.profile ?? []} />
        <Change value={profileChange} />
        <Ph icon={phCaretRight} size={15} className={styles.caret} />
      </Link>

      {full && (
        <Funnel
          steps={[
            { value: data.businessViews, label: t("otvorili djelatnost") },
            { value: sum(touches.map(count)), label: t("kliknuli nešto") },
            { value: count("call") + count("message"), label: t("zvali ili pisali") },
          ]}
        />
      )}
      {data.parts && data.parts.length > 0 && (
        <Section title={t("Šta najviše gledaju")}>
          <ul className={`${styles.card} ${styles.parts}`}>
            {data.parts.map((row, index) => (
              <li key={row.part} style={{ "--part": parts[row.part].colour } as CSSProperties}>
                <Ph icon={parts[row.part].icon} size={28} />
                <strong>{t(parts[row.part].name)}</strong>
                <Change value={analyticsChange(row.views, row.previous)} />
                <b>{number(row.views)}</b>
                <i aria-hidden="true">
                  <span
                    style={{ width: `${(row.views / mostPart) * 100}%`, ...delay(index * 120) }}
                  />
                </i>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <HeatMap data={data} />
      {data.sources && fromAll > 0 && (
        <Section title={t("Odakle dolaze")}>
          <div className={styles.card}>
            <div className={`${styles.sourceBar} ${styles.wipe}`} aria-hidden="true">
              {sources.map(([source, , colour]) => {
                const value = data.sources?.[source] ?? 0;
                return value > 0 ? (
                  <span key={source} style={{ flexGrow: value, background: colour }} />
                ) : null;
              })}
            </div>
            <ul className={styles.sources}>
              {sources.map(([source, name, colour]) => {
                const value = data.sources?.[source] ?? 0;
                return value > 0 ? (
                  <li key={source}>
                    <i style={{ background: colour }} aria-hidden="true" />
                    {t(name)}
                    <b>{Math.round((value / fromAll) * 100)} %</b>
                  </li>
                ) : null;
              })}
            </ul>
          </div>
        </Section>
      )}
      {data.cities && data.cities.length > 0 && (
        <Section title={t("Iz kojih gradova")}>
          <ul className={`${styles.card} ${styles.cities}`}>
            {data.cities.map((row, index) => (
              <li key={row.city}>
                <i
                  aria-hidden="true"
                  style={{ width: `${18 + (row.views / mostCity) * 82}%`, ...delay(index * 90) }}
                />
                <bdi>{row.city}</bdi>
                <b>{number(row.views)}</b>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {full && (
        <a className={styles.export} href={csv} download>
          <Ph icon={phDownloadSimple} size={20} />
          {t("Izvezi podatke")}
        </a>
      )}
    </div>
  );
}
