"use client";

import { type CSSProperties, type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { groupDigits } from "../../lib/admin-overview";
import { msg } from "../../lib/i18n/translate";
import { useT } from "../i18n/LocaleProvider";
import { order } from "./admin-motion";
import look from "./stats.module.css";

/**
 * The administration's charts, drawn by hand in HTML: no chart library. One series, one axis,
 * the number of a bar in a bubble on hover or focus, and "Prikaži kao tabelu" with every value
 * (prototype v5 "statistika"). Colours are the chart tokens --ui-graf*. Each draws in once with
 * motion, none when reduced.
 */

export function dayLabel(day: string) {
  const [year, month, date] = day.split("-");
  return `${Number(date)}. ${Number(month)}. ${year}.`;
}

export const weekdayShort = [
  msg("Pon"),
  msg("Uto"),
  msg("Sri"),
  msg("Čet"),
  msg("Pet"),
  msg("Sub"),
  msg("Ned"),
];

/** Monday is 1, as the statistics count weekdays. */
function weekdayOf(day: string) {
  const date = new Date(`${day}T12:00:00Z`).getUTCDay();
  return date === 0 ? 7 : date;
}

/** A round top for the axis (2, 5 or 10 times a power of ten), so the middle line reads well. */
function niceTop(value: number) {
  const power = 10 ** Math.floor(Math.log10(Math.max(1, value)));
  const step = value / power;
  return (step <= 2 ? 2 : step <= 5 ? 5 : 10) * power;
}

/** Daily bars; arrow keys move between days and the bubble says the number and the date. */
export function DailyChart({
  rows,
  label,
  unit,
}: {
  rows: { day: string; count: number }[];
  label: string;
  unit: (count: number) => string;
}) {
  const t = useT();
  const count = rows.length;
  const top = niceTop(Math.max(0, ...rows.map((row) => row.count)));
  const [active, setActive] = useState(count - 1);
  const bars = useRef<(HTMLButtonElement | null)[]>([]);
  function move(event: KeyboardEvent, index: number) {
    const rtl = document.documentElement.dir === "rtl";
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? count - 1
          : step === undefined
            ? null
            : Math.max(0, Math.min(count - 1, index + step));
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    bars.current[next]?.focus();
  }
  if (!count) return null;
  return (
    <div className={look.chart}>
      {/* biome-ignore lint/a11y/useSemanticElements: a chart's bars, named as one group, as drawn. */}
      <div className={look.plot} role="group" aria-label={label}>
        {rows.map((row, index) => (
          <button
            key={row.day}
            ref={(element) => {
              bars.current[index] = element;
            }}
            type="button"
            className={look.bar}
            data-edge={index < 3 ? "start" : index > count - 4 ? "end" : undefined}
            tabIndex={index === active ? 0 : -1}
            aria-label={`${dayLabel(row.day)}: ${groupDigits(row.count)} ${unit(row.count)}`}
            onFocus={() => setActive(index)}
            onKeyDown={(event) => move(event, index)}
          >
            <i
              data-admin-anim="bar"
              style={{ ...order(index), "--h": `${(row.count / top) * 100}%` } as CSSProperties}
            />
            <span className={look.tip} aria-hidden="true">
              <strong>{groupDigits(row.count)}</strong>
              <span>
                {t(weekdayShort[weekdayOf(row.day) - 1] ?? "")}, {dayLabel(row.day)}
              </span>
            </span>
          </button>
        ))}
        <span className={look.middle} aria-hidden="true">
          {groupDigits(top / 2)}
        </span>
      </div>
      <div className={look.axis} aria-hidden="true">
        <span>{dayLabel(rows[0]?.day ?? "")}</span>
        <span>{dayLabel(rows[count - 1]?.day ?? "")}</span>
      </div>
    </div>
  );
}

/** "Prikaži kao tabelu": the numbers of a chart as a real table, closed until asked. */
export function ChartTable({
  label,
  columns,
  rows,
}: {
  label: string;
  columns: [string, string, ...string[]];
  rows: { key: string; cells: [ReactNode, ...ReactNode[]] }[];
}) {
  const t = useT();
  return (
    <details className={look.more}>
      <summary>{t("Prikaži kao tabelu")}</summary>
      {rows.length ? (
        <div className={look.tableWrap}>
          <table className={look.table} aria-label={label}>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  {row.cells.map((cell, index) =>
                    index === 0 ? (
                      // biome-ignore lint/suspicious/noArrayIndexKey: the columns are fixed.
                      <th key={index} scope="row">
                        {cell}
                      </th>
                    ) : (
                      // biome-ignore lint/suspicious/noArrayIndexKey: the columns are fixed.
                      <td key={index}>{cell}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={look.none}>{t("Nema podataka.")}</p>
      )}
    </details>
  );
}

/** Horizontal bars as a real list: the label and number are text, the bar only shows size. */
export function BarList({
  rows,
  empty,
  numbered = false,
}: {
  rows: { key: string; label: ReactNode; sub?: ReactNode; value: number; note?: ReactNode }[];
  empty: string;
  numbered?: boolean;
}) {
  const top = Math.max(1, ...rows.map((row) => row.value));
  if (!rows.length) return <p className={look.none}>{empty}</p>;
  return (
    <ol className={look.bars} data-numbered={numbered || undefined}>
      {rows.map((row, index) => (
        <li key={row.key}>
          {numbered && <span className={look.place}>{index + 1}</span>}
          <span className={look.barText}>
            <span>{row.label}</span>
            {row.sub && <small>{row.sub}</small>}
          </span>
          <span className={look.track} aria-hidden="true">
            <i
              data-admin-anim="bar-x"
              style={
                {
                  ...order(index),
                  "--w": row.value ? `${Math.max(2, (row.value / top) * 100)}%` : "0%",
                } as CSSProperties
              }
            />
          </span>
          <b>{groupDigits(row.value)}</b>
          {row.note !== undefined && <span className={look.note}>{row.note}</span>}
        </li>
      ))}
    </ol>
  );
}

/** Views by weekday and hour: lighter is fewer, darker more; the strongest cell is named. */
export function HourHeatmap({
  cells,
}: {
  cells: { weekday: number; hour: number; views: number }[];
}) {
  const t = useT();
  const lookup = new Map(cells.map((cell) => [`${cell.weekday}:${cell.hour}`, cell.views]));
  const top = Math.max(0, ...cells.map((cell) => cell.views));
  const peak = cells.reduce<(typeof cells)[number] | null>(
    (best, cell) => (!best || cell.views > best.views ? cell : best),
    null,
  );
  const summary =
    peak && peak.views > 0
      ? t("Najviše pregleda: {dan} {od}–{do} h, {broj}.", {
          dan: t(weekdayShort[peak.weekday - 1] ?? ""),
          od: peak.hour,
          do: peak.hour + 1,
          broj: groupDigits(peak.views),
        })
      : t("Nema pregleda po satima u ovom periodu.");
  return (
    <figure className={look.heatFigure}>
      <div className={look.heat} role="img" aria-label={summary}>
        <div className={look.heatHours} aria-hidden="true">
          <span />
          {[0, 6, 12, 18].map((hour) => (
            <span key={hour} style={{ gridColumn: `${hour + 2} / span 6` }}>
              {String(hour).padStart(2, "0")}
            </span>
          ))}
        </div>
        {weekdayShort.map((name, row) => (
          <div key={name} className={look.heatRow} aria-hidden="true">
            <span>{t(name)}</span>
            {Array.from({ length: 24 }, (_, hour) => {
              const views = lookup.get(`${row + 1}:${hour}`) ?? 0;
              return (
                <i
                  // biome-ignore lint/suspicious/noArrayIndexKey: hours are fixed positions.
                  key={hour}
                  data-admin-anim={views ? "pop" : undefined}
                  data-empty={!views || undefined}
                  style={
                    {
                      ...order(hour),
                      "--heat": views && top ? 0.2 + (views / top) * 0.8 : 0,
                    } as CSSProperties
                  }
                />
              );
            })}
          </div>
        ))}
      </div>
      <figcaption className={look.heatNote}>
        {summary} {t("Svjetlije je manje pregleda, tamnije više.")}
      </figcaption>
    </figure>
  );
}
