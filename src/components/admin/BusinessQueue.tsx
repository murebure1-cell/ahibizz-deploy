"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { adminSectionPath, businessLocationBatchPath } from "../../lib/admin-navigation";
import type { AdminDecisions, DecisionRow } from "../../lib/admin-overview";
import { msg } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import {
  AdminTable,
  Avatar,
  Empty,
  ErrorBox,
  kit,
  Pills,
  SkeletonRows,
  State,
  type Tone,
  useAgo,
  Who,
} from "./AdminKit";
import type { Resource } from "./admin-data";
import look from "./articles.module.css";
import styles from "./business-queue.module.css";
import { DecisionDrawer, publishChecks } from "./DecisionDrawer";

type Filter = "nove" | "izmjene" | "dopuna" | "sve";
type Stage = Exclude<Filter, "sve">;

/** Where a waiting business stands, from the board's own columns and the business' status. */
function stageOf(row: DecisionRow): Stage {
  if (row.column === "dopuna") return "dopuna";
  return row.business?.status === "pending" ? "nove" : "izmjene";
}
const stageNames: Record<Stage, string> = {
  nove: msg("Nova djelatnost čeka pregled"),
  izmjene: msg("Izmjene čekaju pregled"),
  dopuna: msg("Vraćena na dopunu"),
};
const stageTones: Record<Stage, Tone | undefined> = {
  nove: "wait",
  izmjene: "wait",
  dopuna: undefined,
};
/** A business has no photograph on the board, so its card takes a colour of the family. */
const tones = ["plava", "limeta", "orhideja", "cijan", "lavanda", "ljubicasta"] as const;
function toneOf(name: string) {
  let sum = 0;
  for (const character of name) sum = (sum + (character.codePointAt(0) ?? 0)) % 997;
  return tones[sum % tones.length];
}

/**
 * Djelatnosti prije objave (prototype v5 "odobrenja/djelatnosti"): the businesses waiting for the
 * administration, as cards or rows. A card opens its facts and checks in the side panel; the
 * decision itself stays on the business' full review screen, which the panel opens.
 */
export function BusinessQueue({
  accountId,
  decisions,
  onDecided,
}: {
  accountId: string;
  decisions: Resource<AdminDecisions>;
  onDecided: () => void;
}) {
  const t = useT();
  const ago = useAgo();
  const [filter, setFilter] = useState<Filter>("nove");
  const [view, setView] = useState<"ploca" | "lista">("ploca");
  const [open, setOpen] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
  const waiting = useMemo(
    () =>
      (decisions.data?.rows ?? []).filter(
        (row) => row.kind === "djelatnost" && row.column !== "rijeseno",
      ),
    [decisions.data],
  );
  const counts = useMemo(() => {
    const next: Record<Filter, number> = { nove: 0, izmjene: 0, dopuna: 0, sve: waiting.length };
    for (const row of waiting) next[stageOf(row)] += 1;
    return next;
  }, [waiting]);
  const list = filter === "sve" ? waiting : waiting.filter((row) => stageOf(row) === filter);
  const openIndex = open ? list.findIndex((row) => row.id === open) : -1;
  const truncated = decisions.data?.truncated;

  function checkText(row: DecisionRow) {
    const checks = publishChecks(row);
    if (!checks.length) return "";
    return t("Provjera: {n} od {ukupno}", {
      n: checks.filter((check) => check.ok).length,
      ukupno: checks.length,
    });
  }
  const place = (row: DecisionRow) =>
    [row.business?.category, row.business?.city].filter(Boolean).join(", ");

  return (
    <div className={styles.queue}>
      <div className={kit.toolbar}>
        <Pills
          label={t("Djelatnosti prije objave")}
          row
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setOpen(null);
          }}
          items={[
            { id: "nove", label: t("Nove"), count: decisions.data ? counts.nove : null },
            { id: "izmjene", label: t("Izmjene"), count: decisions.data ? counts.izmjene : null },
            {
              id: "dopuna",
              label: t("Vraćene na dopunu"),
              count: decisions.data ? counts.dopuna : null,
            },
            { id: "sve", label: t("Sve"), count: decisions.data ? counts.sve : null },
          ]}
        />
        <span className={kit.toolbarEnd}>
          <span className={styles.links}>
            <Link className={kit.textLink} href={adminSectionPath("businesses")} prefetch={false}>
              {t("Sve djelatnosti")}
            </Link>
            <Link className={kit.textLink} href={businessLocationBatchPath} prefetch={false}>
              {t("Lokacije")}
            </Link>
          </span>
          <fieldset className={kit.viewToggle}>
            <legend className={kit.sr}>{t("Prikaz")}</legend>
            <button
              type="button"
              aria-pressed={view === "ploca"}
              aria-label={t("Kartice")}
              onClick={() => setView("ploca")}
            >
              <Icon name="grid" />
            </button>
            <button
              type="button"
              aria-pressed={view === "lista"}
              aria-label={t("Lista")}
              onClick={() => setView("lista")}
            >
              <Icon name="menu" />
            </button>
          </fieldset>
        </span>
      </div>

      {decisions.error ? (
        <ErrorBox text={decisions.error} onRetry={decisions.reload} />
      ) : !decisions.data ? (
        <SkeletonRows count={3} />
      ) : !list.length ? (
        <Empty
          icon="shop"
          title={
            filter === "dopuna"
              ? t("Nijedna djelatnost nije vraćena na dopunu.")
              : t("Nijedna djelatnost ne čeka pregled.")
          }
          text={t("Kad vlasnik pošalje djelatnost ili izmjene, pojavit će se ovdje.")}
        />
      ) : view === "ploca" ? (
        <ul className={look.grid} aria-label={t("Djelatnosti prije objave")}>
          {list.map((row) => {
            const stage = stageOf(row);
            return (
              <li key={row.id}>
                <button
                  type="button"
                  className={`${look.card} ${styles.card}`}
                  aria-current={open === row.id ? "true" : undefined}
                  onClick={() => setOpen(row.id)}
                >
                  <span
                    className={look.cover}
                    style={{
                      ["--tone" as string]: `var(--ton-${toneOf(row.business?.category ?? row.title)})`,
                    }}
                    aria-hidden="true"
                  >
                    <Avatar name={row.title} size={64} />
                    <span>
                      {row.business && row.business.photos > 0
                        ? t("{n} slika na profilu", { n: row.business.photos })
                        : t("Bez slika")}
                    </span>
                  </span>
                  <span className={look.state}>
                    <State tone={stageTones[stage]}>{t(stageNames[stage])}</State>
                  </span>
                  <strong>
                    <bdi>{row.title}</bdi>
                  </strong>
                  <span className={look.meta}>{place(row) || t(row.detail)}</span>
                  <span className={styles.checks}>{checkText(row)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <AdminTable
          label={t("Djelatnosti prije objave")}
          columns={[
            { label: t("Djelatnost") },
            { label: t("Mjesto") },
            { label: t("Provjera") },
            { label: t("Čeka") },
            { label: t("Stanje") },
          ]}
          selected={open}
          onOpen={setOpen}
          rows={list.map((row) => {
            const stage = stageOf(row);
            return {
              key: row.id,
              name: row.title,
              first: (
                <Who
                  name={row.title}
                  sub={row.business?.category ?? t(row.detail)}
                  onOpen={() => setOpen(row.id)}
                />
              ),
              cells: [
                [row.business?.city ?? "—", t("Mjesto")],
                [checkText(row) || "—", t("Provjera")],
                [now ? ago(row.at, now) : "", t("Čeka")],
                [
                  <State key="s" tone={stageTones[stage]}>
                    {t(stageNames[stage])}
                  </State>,
                  t("Stanje"),
                ],
              ],
            };
          })}
        />
      )}
      {truncated && <p className={kit.quiet}>{t("Prikazano je prvih 100 po vrsti.")}</p>}

      <DecisionDrawer
        accountId={accountId}
        rows={list}
        index={openIndex}
        label={t("Djelatnosti prije objave")}
        onMove={(next) => setOpen(list[next]?.id ?? null)}
        onClose={() => setOpen(null)}
        onReturn={() => {}}
        onDecided={() => {
          setOpen(null);
          onDecided();
        }}
      />
    </div>
  );
}
