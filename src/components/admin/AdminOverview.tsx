"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { type AlertItem, alertRules, shortDate } from "../../lib/admin-alerts";
import {
  type AdminSection,
  adminSectionPath,
  moderationQueuePath,
  sponsoredBannersPath,
} from "../../lib/admin-navigation";
import {
  type AdminDecisions,
  type DecisionColumn,
  type DecisionKind,
  type DecisionRow,
  groupDigits,
  type AdminOverview as Overview,
  type PositiveItem,
  percentChange,
  readAdminOverview,
  signedPercent,
} from "../../lib/admin-overview";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { clearBrowserMessagingRecovery } from "../../lib/messaging-recovery-storage";
import { useAppAppearance } from "../appearance/AppAppearance";
import { Icon, type IconName } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import {
  Avatar,
  Chip,
  Empty,
  ErrorBox,
  Kind,
  kit,
  Pills,
  SkeletonRows,
  State,
  useAgo,
} from "./AdminKit";
import { type Resource, useAdminResource } from "./admin-data";
import { CountUp } from "./admin-motion";
import { ReturnSheet } from "./DecisionBoard";
import { DecisionDrawer, kindIds, outcomeName } from "./DecisionDrawer";
import { decisionTitle, kindLabels } from "./decision-actions";
import { MessagePreview, type PreparedMessage } from "./MessagePreview";
import look from "./today.module.css";

const days = [
  msg("Nedjelja"),
  msg("Ponedjeljak"),
  msg("Utorak"),
  msg("Srijeda"),
  msg("Četvrtak"),
  msg("Petak"),
  msg("Subota"),
];

/** "Dobro jutro." and "Petak, 11. 12. 2026." in Sarajevo. */
function greeting(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB-u-nu-latn", {
      timeZone: "Europe/Sarajevo",
      weekday: "short",
      day: "numeric",
      month: "numeric",
      year: "numeric",
      hour: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday ?? "");
  const hour = Number(parts.hour);
  return {
    hello: hour < 11 ? msg("Dobro jutro.") : hour < 18 ? msg("Dobar dan.") : msg("Dobro veče."),
    day: days[weekday] ?? "",
    date: `${parts.day}. ${parts.month}. ${parts.year}.`,
  };
}

const tileIds = ["accounts", "businesses", "views", "bookings"] as const;
type TileId = (typeof tileIds)[number];
const tileNames: Record<TileId, string> = {
  accounts: msg("Članovi"),
  businesses: msg("Aktivne djelatnosti"),
  views: msg("Pregledi danas"),
  bookings: msg("Termini ove sedmice"),
};

function positiveMessage(item: PositiveItem): PreparedMessage {
  return {
    id: `pozitivno:${item.kind}:${item.businessId}`,
    businessId: item.businessId,
    businessTitle: item.title,
    recipient: item.ownerName,
    template:
      item.kind === "termini"
        ? "termini"
        : item.kind === "rast"
          ? "rast"
          : item.city
            ? "najposjeceniji"
            : "najposjeceniji-kategorija",
    values:
      item.kind === "termini"
        ? { n: String(item.value) }
        : item.kind === "rast"
          ? { p: String(item.percent ?? 0) }
          : { kategorija: item.category, ...(item.city ? { grad: item.city } : {}) },
  };
}

const reviewLabels: Record<DecisionKind, string> = {
  nalog: msg("Pregledaj nalog"),
  djelatnost: msg("Pregledaj djelatnost"),
  reel: msg("Pregledaj snimak"),
  prijava: msg("Pregledaj prijavu"),
  investitor: msg("Otvori prijavu"),
};
type Step = {
  href: string;
  icon: IconName;
  name: string;
  kind: DecisionKind | null;
  forms: [string, string, string];
};
const steps: Step[] = [
  {
    href: adminSectionPath("accounts"),
    icon: "user",
    name: msg("Članovi"),
    kind: "nalog",
    forms: [msg("{n} čeka tebe"), msg("{n} čekaju tebe"), msg("{n} čeka tebe")],
  },
  {
    href: adminSectionPath("businessQueue"),
    icon: "shop",
    name: msg("Djelatnosti prije objave"),
    kind: "djelatnost",
    forms: [msg("{n} čeka pregled"), msg("{n} čekaju pregled"), msg("{n} čeka pregled")],
  },
  {
    href: "/administracija/zahtjevi",
    icon: "message",
    name: msg("Zahtjevi i prijave"),
    kind: "prijava",
    forms: [
      msg("{n} otvoren zahtjev"),
      msg("{n} otvorena zahtjeva"),
      msg("{n} otvorenih zahtjeva"),
    ],
  },
  {
    href: moderationQueuePath,
    icon: "warning",
    name: msg("Nalazi i prijave"),
    kind: null,
    forms: ["", "", ""],
  },
  {
    href: "/administracija/reels",
    icon: "play",
    name: msg("Reels"),
    kind: "reel",
    forms: [msg("{n} čeka pregled"), msg("{n} čekaju pregled"), msg("{n} čeka pregled")],
  },
  {
    href: sponsoredBannersPath,
    icon: "star",
    name: msg("Sponzorisano"),
    kind: null,
    forms: ["", "", ""],
  },
];
const keyOf = (row: DecisionRow) => `${row.kind}:${row.id}`;

/**
 * Danas (Airbnb's "Today" for hosts): the greeting and what waits, where it waits, the decisions
 * as cards with their detail in the side panel, the day in numbers, good news ready to send and
 * what ends in the next 30 days. Every figure is the database's; nothing is made up.
 */
export function AdminOverview({
  accountId,
  decisions,
  onNavigate,
  onDecided,
  billing = null,
  tabs,
}: {
  accountId: string;
  /** Danas' sub-tabs (Pregled, Odluke, Upozorenja), under the greeting. */
  tabs?: ReactNode;
  /**
   * The mode of web billing from the server's render; null while it is off. "proba": the trial
   * app pays through its own simulator, with no Dodo account behind it.
   */
  billing?: "test" | "live" | "proba" | null;
  decisions: Resource<AdminDecisions>;
  alerts: Resource<AlertItem[]>;
  onNavigate: (section: AdminSection) => void;
  onDecided: () => void;
}) {
  const { t, locale } = useI18n();
  const ago = useAgo();
  const overview = useAdminResource(
    accountId,
    "/api/admin/overview",
    "overview",
    readAdminOverview,
  );
  const { resetAppearance } = useAppAppearance();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const [column, setColumn] = useState<DecisionColumn>("novo");
  const [open, setOpen] = useState<string | null>(null);
  const [returning, setReturning] = useState<DecisionRow | null>(null);
  const [message, setMessage] = useState<PreparedMessage | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const [leaving, setLeaving] = useState(false);
  const rows = decisions.data?.rows ?? [];
  const byColumn = useMemo(() => {
    const result: Record<DecisionColumn, DecisionRow[]> = { novo: [], dopuna: [], rijeseno: [] };
    for (const row of rows) result[row.column].push(row);
    return result;
  }, [rows]);
  const list = byColumn[column];
  const openIndex = open ? list.findIndex((row) => keyOf(row) === open) : -1;
  const waitingBy = (kind: DecisionKind) => byColumn.novo.filter((row) => row.kind === kind).length;
  const ending = overview.data?.promotions ?? [];
  const endingWeek = ending.filter(
    (item) => Date.parse(item.endsAt) - Date.now() <= alertRules.promotionDays * 86_400_000,
  ).length;
  async function signOut() {
    if (leaving) return;
    setLeaving(true);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error("sign-out");
      clearBrowserMessagingRecovery(accountId);
      resetAppearance();
      window.location.assign("/prijava");
    } catch {
      setLeaving(false);
    }
  }
  const hello = now ? greeting(now) : null;
  const weekday =
    now && locale !== "bs"
      ? new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "Europe/Sarajevo" }).format(
          now,
        )
      : hello
        ? t(hello.day)
        : "";
  const count = (n: number, forms: readonly [string, string, string]) =>
    t(bosnianForm(n, forms[0], forms[1], forms[2]), { n: groupDigits(n) });
  function tile(id: TileId, data: Overview) {
    if (id === "accounts")
      return {
        value: data.accounts.total,
        sub: t("+{n} novih aktivnih ove sedmice", { n: groupDigits(data.accounts.thisWeek) }),
      };
    if (id === "businesses")
      return {
        value: data.businesses.active,
        sub: t("+{n} objavljeno ovaj mjesec", { n: groupDigits(data.businesses.thisMonth) }),
      };
    if (id === "views") {
      const change = percentChange(data.views.today, data.views.yesterday);
      return {
        value: data.views.today,
        sub:
          change === null
            ? t("Jučer bez pregleda, nema poređenja")
            : t("{p} od jučer", { p: signedPercent(change) }),
      };
    }
    return {
      value: data.bookings.week,
      sub: count(data.bookings.requested, [
        msg("{n} čeka potvrdu"),
        msg("{n} čekaju potvrdu"),
        msg("{n} čeka potvrdu"),
      ]),
    };
  }
  const empties: Record<DecisionColumn, { title: string; text: string }> = {
    novo: {
      title: t("Sve je odlučeno."),
      text: t("Kad stigne novi nalog, djelatnost, reel ili prijava, pojavi se ovdje."),
    },
    dopuna: {
      title: t("Niko ne dopunjuje."),
      text: t("Ovdje stoji ono što si vratio uz razlog, dok vlasnik ne pošalje ponovo."),
    },
    rijeseno: {
      title: t("Danas još ništa nije riješeno."),
      text: t("Odluke koje doneseš danas stoje ovdje do ponoći."),
    },
  };
  return (
    <>
      <div className={look.hello}>
        <div>
          <h1 id="naslov-stranice" tabIndex={-1} data-design="admin-heading">
            {t(hello?.hello ?? msg("Dobar dan."))}
          </h1>
          <p>{hello ? `${weekday}, ${hello.date}` : " "}</p>
          <p>
            {decisions.data && (
              <b>
                {count(decisions.data.open, [
                  msg("{n} čeka tvoju odluku"),
                  msg("{n} čekaju tvoju odluku"),
                  msg("{n} čeka tvoju odluku"),
                ])}
              </b>
            )}
            {overview.data && endingWeek > 0 && (
              <>
                {decisions.data ? ", " : ""}
                {count(endingWeek, [
                  msg("{n} isticanje ističe ove sedmice"),
                  msg("{n} isticanja ističu ove sedmice"),
                  msg("{n} isticanja ističe ove sedmice"),
                ])}
              </>
            )}
          </p>
        </div>
        <Chip icon="info">
          {billing === "proba"
            ? "Naplata uključena · probno plaćanje"
            : billing
              ? `Naplata uključena · Dodo (${billing})`
              : "Naplata isključena"}
        </Chip>
      </div>

      {tabs}

      <section className={kit.section} aria-labelledby="gdje-ceka">
        <div className={kit.sectionHead}>
          <h2 id="gdje-ceka">{t("Gdje čeka")}</h2>
        </div>
        <div className={look.steps} aria-busy={decisions.loading || undefined}>
          {steps.map((step) => {
            const waiting = step.kind && decisions.data ? waitingBy(step.kind) : null;
            return (
              <Link key={step.href} href={step.href} prefetch={false} className={look.step}>
                <Icon name={step.icon} aria-hidden="true" />
                <b>{t(step.name)}</b>
                <span>
                  {step.kind === null
                    ? t("Otvori listu")
                    : waiting === null
                      ? " "
                      : waiting
                        ? count(waiting, step.forms)
                        : t("Ništa ne čeka")}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <section className={kit.section} aria-labelledby="za-odluku">
        <div className={kit.sectionHead}>
          <h2 id="za-odluku">{t("Čeka tebe")}</h2>
        </div>
        <div className={kit.toolbar}>
          <Pills
            label={t("Čeka tebe")}
            row
            value={column}
            onChange={(next) => {
              setOpen(null);
              setColumn(next);
            }}
            items={[
              {
                id: "novo",
                label: t("Čeka odluku"),
                count: decisions.data ? byColumn.novo.length : null,
              },
              {
                id: "dopuna",
                label: t("Čeka dopunu"),
                count: decisions.data ? byColumn.dopuna.length : null,
              },
              {
                id: "rijeseno",
                label: t("Riješeno danas"),
                count: decisions.data ? byColumn.rijeseno.length : null,
              },
            ]}
          />
        </div>
        {decisions.error ? (
          <ErrorBox text={decisions.error} onRetry={decisions.reload} />
        ) : !decisions.data ? (
          <div className={look.decisions} aria-busy="true">
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className={look.decision}
                style={{ cursor: "default" }}
                aria-hidden="true"
              >
                <span
                  className={kit.skeleton}
                  style={{ height: 28, width: "40%", borderRadius: 999 }}
                />
                <span className={kit.skeleton} style={{ height: 18, width: "80%" }} />
                <span className={kit.skeleton} style={{ height: 14, width: "60%" }} />
                <span className={kit.skeleton} style={{ height: 44, marginTop: 8 }} />
              </div>
            ))}
          </div>
        ) : !list.length ? (
          <Empty
            heading="h3"
            title={empties[column].title}
            text={empties[column].text}
            action={
              column === "novo" && byColumn.rijeseno.length ? (
                <button
                  type="button"
                  className="button button-ink button-small"
                  onClick={() => setColumn("rijeseno")}
                >
                  {t("Pogledaj riješeno danas")}
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className={look.decisions}>
            {list.map((row) => {
              const key = keyOf(row);
              return (
                <article
                  key={key}
                  className={look.decision}
                  aria-current={open === key || undefined}
                >
                  <div className={look.decisionTop}>
                    <Kind kind={kindIds[row.kind]}>{t(kindLabels[row.kind])}</Kind>
                    <span className={kit.age}>
                      {row.column === "rijeseno"
                        ? shortDate(row.at)
                        : now
                          ? ago(row.at, now.getTime())
                          : ""}
                    </span>
                  </div>
                  <div className={look.decisionBody}>
                    <Avatar name={row.title} size={48} />
                    <div>
                      <h3>
                        <button type="button" onClick={() => setOpen(key)}>
                          {decisionTitle(row, t)}
                        </button>
                      </h3>
                      <p>{t(row.detail)}</p>
                    </div>
                  </div>
                  <div className={look.decisionFoot}>
                    {row.column === "novo" ? (
                      <button
                        type="button"
                        className="button button-small"
                        onClick={() => setOpen(key)}
                      >
                        {t(reviewLabels[row.kind])}
                      </button>
                    ) : row.column === "rijeseno" ? (
                      <State tone="ok">{t(outcomeName(row))}</State>
                    ) : (
                      <State tone="wait">
                        {row.kind === "nalog"
                          ? t("Čeka potvrdu emaila")
                          : t("Čeka dopunu vlasnika")}
                      </State>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className={kit.section} aria-labelledby="brojke">
        <div className={kit.sectionHead}>
          <h2 id="brojke">{t("Brojke")}</h2>
          <button type="button" className={kit.textLink} onClick={() => onNavigate("statistics")}>
            {t("Statistika")}
          </button>
        </div>
        {overview.error ? (
          <ErrorBox text={overview.error} onRetry={overview.reload} />
        ) : (
          <div className={look.numbers} aria-busy={overview.loading || undefined}>
            {tileIds.map((id) => {
              const facts = overview.data ? tile(id, overview.data) : null;
              return (
                <div key={id} className={look.number}>
                  <span>{t(tileNames[id])}</span>
                  <strong>
                    {facts ? (
                      <CountUp value={facts.value} />
                    ) : (
                      <span
                        className={kit.skeleton}
                        style={{ display: "block", height: 34, width: 64 }}
                      />
                    )}
                  </strong>
                  <small>{facts?.sub ?? " "}</small>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className={`${look.twoColumns} ${kit.section}`}>
        <section aria-labelledby="pozitivno">
          <div className={kit.sectionHead}>
            <div>
              <h2 id="pozitivno">{t("Pozitivno")}</h2>
              <p>{t("Čestitke su spremne, šalješ ih ti")}</p>
            </div>
          </div>
          {!overview.data ? (
            overview.error ? null : (
              <SkeletonRows count={3} />
            )
          ) : !overview.data.positive.length ? (
            <Empty
              heading="h3"
              icon="star"
              title={t("Nema novih čestitki.")}
              text={t("Još nema djelatnosti s dovoljno pregleda ili termina za čestitku.")}
            />
          ) : (
            <ul className={kit.rows}>
              {overview.data.positive.slice(0, 5).map((item) => {
                const prepared = positiveMessage(item);
                return (
                  <li key={prepared.id}>
                    <span className={kit.mark} data-tone="ok" aria-hidden="true">
                      <Icon name="star" />
                    </span>
                    <span className={kit.whoText}>
                      <b>{item.title}</b>
                      <span>
                        {item.kind === "najposjeceniji"
                          ? t("Najposjećeniji: {kategorija}", {
                              kategorija: `${item.category}${item.city ? `, ${item.city}` : ""}`,
                            })
                          : item.kind === "termini"
                            ? t("Najviše termina ove sedmice: {n}", { n: item.value })
                            : t("Pregledi +{p} % za 30 dana", { p: item.percent ?? 0 })}
                        {" · "}
                        {t("Vlasnik: {ime}", { ime: item.ownerName })}
                      </span>
                    </span>
                    {sent.includes(prepared.id) ? (
                      <State tone="ok">{t("Poslano")}</State>
                    ) : (
                      <button
                        type="button"
                        className="button button-soft button-small"
                        onClick={() => setMessage(prepared)}
                      >
                        {t("Pošalji čestitku")}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="istice">
          <div className={kit.sectionHead}>
            <div>
              <h2 id="istice">{t("Ističe uskoro")}</h2>
              <p>{t("Sljedećih 30 dana")}</p>
            </div>
            <button type="button" className={kit.textLink} onClick={() => onNavigate("alerts")}>
              {t("Upozorenja")}
            </button>
          </div>
          {!overview.data ? (
            overview.error ? null : (
              <SkeletonRows count={2} />
            )
          ) : (
            <>
              {ending.length > 0 && now && (
                <div
                  className={look.timeline}
                  role="img"
                  aria-label={t("Vremenska linija isticanja za sljedećih 30 dana")}
                >
                  {ending.map((item) => {
                    const left = Math.max(
                      0,
                      Math.min(1, (Date.parse(item.endsAt) - now.getTime()) / (30 * 86_400_000)),
                    );
                    return (
                      <i
                        key={item.id}
                        style={{ insetInlineStart: `${left * 100}%` }}
                        data-urgent={left * 30 <= alertRules.promotionDays || undefined}
                      />
                    );
                  })}
                  <span>{t("danas")}</span>
                  <span>{t("za 30 dana")}</span>
                </div>
              )}
              {ending.length ? (
                <ul className={kit.rows}>
                  {now &&
                    ending.map((item) => {
                      const daysLeft = Math.max(
                        0,
                        Math.ceil((Date.parse(item.endsAt) - now.getTime()) / 86_400_000),
                      );
                      return (
                        <li key={item.id}>
                          <span className={kit.mark} aria-hidden="true">
                            <Icon name="clock" />
                          </span>
                          <span className={kit.whoText}>
                            <b>{item.title}</b>
                            <span>
                              {t("Sponzorisano, ističe {datum}", { datum: shortDate(item.endsAt) })}
                            </span>
                          </span>
                          <span className={kit.age}>
                            {count(daysLeft, [
                              msg("za {n} dan"),
                              msg("za {n} dana"),
                              msg("za {n} dana"),
                            ])}
                          </span>
                        </li>
                      );
                    })}
                </ul>
              ) : (
                <Empty
                  heading="h3"
                  icon="clock"
                  title={t("Ništa ne ističe u sljedećih 30 dana.")}
                />
              )}
              <p className={`${kit.quiet} ${kit.spaced}`}>
                {billing
                  ? "Rok članarine i besplatne godine je u „Članarine”, kolona „Naplata”."
                  : "Rok članarine i besplatne godine: bez podataka. Čeka odluku od kada teče članarina."}
              </p>
            </>
          )}
        </section>
      </div>

      <div className={kit.footNote}>
        <Icon name="info" aria-hidden="true" />
        <span>
          {t("Ovo je nalog administracije. Objave i odluke nose ovo ime, ne tvoje lično.")}
        </span>
        <button
          type="button"
          className={kit.textLink}
          disabled={leaving}
          onClick={() => void signOut()}
        >
          {t("Odjava")}
        </button>
      </div>

      <DecisionDrawer
        accountId={accountId}
        rows={list}
        index={openIndex}
        label={t("Čeka tebe")}
        onMove={(next) => {
          const row = list[next];
          if (row) setOpen(keyOf(row));
        }}
        onClose={() => setOpen(null)}
        onReturn={(row) => setReturning(row)}
        onDecided={() => {
          setOpen(null);
          onDecided();
        }}
      />
      <ReturnSheet
        accountId={accountId}
        row={returning}
        onClose={() => setReturning(null)}
        onDone={() => {
          setOpen(null);
          onDecided();
        }}
      />
      <MessagePreview
        accountId={accountId}
        message={message}
        onClose={() => setMessage(null)}
        onSent={(id) => setSent((all) => [...all, id])}
      />
    </>
  );
}
