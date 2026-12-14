"use client";

import type { ReactNode } from "react";
import { groupDigits, share, trailingAverage } from "../../lib/admin-overview";
import { order } from "./admin-motion";
import styles from "./admin-web.module.css";

/**
 * The administration's charts, drawn by hand in SVG and HTML: no chart library. Each one gives
 * its numbers in words to a screen reader, and draws in once with motion (none when reduced).
 */

function dayLabel(day: string) {
  const [, month, date] = day.split("-");
  return `${Number(date)}. ${Number(month)}.`;
}

/** Daily bars with the seven-day average as a line drawn over them. */
export function DailyChart({ rows }: { rows: { day: string; count: number }[] }) {
  const values = rows.map((row) => row.count);
  const average = trailingAverage(values);
  const top = Math.max(1, ...values, ...average);
  const width = rows.length;
  const line = average
    .map((value, index) => `${index === 0 ? "M" : "L"}${index + 0.5},${100 - (value / top) * 92}`)
    .join(" ");
  const ticks = rows.length > 1 ? [0, Math.floor((rows.length - 1) / 2), rows.length - 1] : [0];
  const total = values.reduce((sum, value) => sum + value, 0);
  return (
    <figure className={styles.chart}>
      <svg
        className={styles.daily}
        viewBox={`0 0 ${width} 100`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Registracije po danu: ukupno ${groupDigits(total)}, najviše ${groupDigits(Math.max(0, ...values))} u jednom danu.`}
      >
        {rows.map((row, index) => (
          <rect
            key={row.day}
            data-admin-anim="bar"
            style={order(index)}
            x={index + 0.15}
            width={0.7}
            y={100 - (row.count / top) * 92}
            height={(row.count / top) * 92}
            className={styles.dailyBar}
          />
        ))}
        <g data-admin-anim="draw">
          <path d={line} className={styles.dailyLine} vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
      <div className={styles.axis} aria-hidden="true">
        {ticks.map((index) => (
          <span key={index}>{rows[index] ? dayLabel(rows[index].day) : ""}</span>
        ))}
      </div>
      <figcaption className={styles.legend}>
        <span data-mark="bar">dnevno</span>
        <span data-mark="line">prosjek 7 dana</span>
      </figcaption>
      <table className={styles.srOnly}>
        <caption>Registracije po danu</caption>
        <tbody>
          {rows.map((row) => (
            <tr key={row.day}>
              <th scope="row">{dayLabel(row.day)}</th>
              <td>{row.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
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
  if (!rows.length) return <p className={styles.empty}>{empty}</p>;
  return (
    <ol className={styles.bars} data-numbered={numbered || undefined}>
      {rows.map((row, index) => (
        <li key={row.key}>
          {numbered && <span className={styles.place}>{index + 1}</span>}
          <span className={styles.barText}>
            <span className={styles.barLabel}>{row.label}</span>
            {row.sub && <small>{row.sub}</small>}
          </span>
          <span className={styles.barTrack} aria-hidden="true">
            <span
              data-admin-anim="bar-x"
              style={{ ...order(index), width: `${Math.max(2, (row.value / top) * 100)}%` }}
            />
          </span>
          <b className={styles.barValue}>{groupDigits(row.value)}</b>
          {row.note !== undefined && <span className={styles.barNote}>{row.note}</span>}
        </li>
      ))}
    </ol>
  );
}

/** A ring of parts; the legend beside it carries every number. */
export function Donut({
  parts,
  label,
}: {
  parts: { key: string; label: ReactNode; value: number }[];
  label: string;
}) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  let offset = 0;
  return (
    <div className={styles.donutWrap}>
      <svg viewBox="0 0 42 42" className={styles.donut} role="img" aria-label={label}>
        <circle cx="21" cy="21" r="15.915" className={styles.donutTrack} />
        {total > 0 &&
          parts.map((part, index) => {
            const length = (part.value / total) * 100;
            const segment = (
              <circle
                key={part.key}
                cx="21"
                cy="21"
                r="15.915"
                data-part={index}
                data-admin-anim="seg"
                style={order(index)}
                className={styles.donutPart}
                strokeDasharray={`${length} ${100 - length}`}
                strokeDashoffset={25 - offset}
              />
            );
            offset += length;
            return segment;
          })}
        <text x="21" y="23.5" className={styles.donutTotal}>
          {groupDigits(total)}
        </text>
      </svg>
      <ul className={styles.donutLegend}>
        {parts.map((part, index) => (
          <li key={part.key} data-part={index}>
            <span>{part.label}</span>
            <b>{groupDigits(part.value)}</b>
            <small>{share(part.value, total) ?? 0} %</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

const weekdayNames = ["Pon", "Uto", "Sri", "Čet", "Pet", "Sub", "Ned"];
const weekdayLong = ["ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota", "nedjelja"];

/** Views by weekday and hour; the strongest cell is named in words. */
export function HourHeatmap({
  cells,
}: {
  cells: { weekday: number; hour: number; views: number }[];
}) {
  const lookup = new Map(cells.map((cell) => [`${cell.weekday}:${cell.hour}`, cell.views]));
  const top = Math.max(0, ...cells.map((cell) => cell.views));
  const peak = cells.reduce<(typeof cells)[number] | null>(
    (best, cell) => (!best || cell.views > best.views ? cell : best),
    null,
  );
  const summary = peak
    ? `Najviše pregleda: ${weekdayLong[peak.weekday - 1]} ${peak.hour}–${peak.hour + 1} h, ${groupDigits(peak.views)}.`
    : "Nema pregleda po satima u ovom periodu.";
  return (
    <figure className={styles.chart}>
      <figcaption className={styles.peak}>
        {peak
          ? `vrh: ${weekdayLong[peak.weekday - 1]} ${peak.hour}–${peak.hour + 1} h`
          : "bez podataka"}
      </figcaption>
      <div className={styles.heat} role="img" aria-label={summary}>
        {weekdayNames.map((name, row) => (
          <div key={name} className={styles.heatRow} aria-hidden="true">
            <span>{name}</span>
            {Array.from({ length: 24 }, (_, hour) => {
              const views = lookup.get(`${row + 1}:${hour}`) ?? 0;
              return (
                <i
                  // biome-ignore lint/suspicious/noArrayIndexKey: hours are fixed positions.
                  key={hour}
                  data-admin-anim={views ? "pop" : undefined}
                  style={{
                    ...order(hour),
                    opacity: views && top ? 0.18 + (views / top) * 0.82 : undefined,
                  }}
                  data-empty={!views || undefined}
                />
              );
            })}
          </div>
        ))}
        <div className={styles.heatHours} aria-hidden="true">
          <span />
          {[0, 6, 12, 18].map((hour) => (
            <span key={hour} style={{ gridColumn: `${hour + 2} / span 6` }}>
              {hour}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
