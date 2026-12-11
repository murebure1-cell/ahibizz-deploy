"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { type AccountOverviewFacts, readOverview } from "../../lib/account-overview";
import { accountShortcuts } from "../../lib/account-shortcuts";
import {
  type BusinessAgenda,
  type BusinessTodayData,
  businessInquiryPath,
  businessUuid,
  type CalendarKind,
  ownerCalendarPath,
} from "../../lib/business-today";
import { homeDayLine, localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { RowPill } from "../ui/Rows";
import { AccountIcon } from "./AccountIcon";
import styles from "./business-today.module.css";
import screen from "./screen.module.css";
import { UnreadDot } from "./UnreadDot";

const label: Record<CalendarKind, string> = {
  service: msg("Termini"),
  rental: msg("Najam vozila"),
  stay: msg("Smještaj"),
};
const emptyText: Record<CalendarKind, string> = {
  service: msg("Danas nema termina."),
  rental: msg("Danas nema najmova."),
  stay: msg("Danas nema boravaka."),
};
const status: Record<string, { text: string; kind: "ok" | "wait" | "off" }> = {
  requested: { text: msg("Na čekanju"), kind: "wait" },
  confirmed: { text: msg("Potvrđeno"), kind: "ok" },
  completed: { text: msg("Održano"), kind: "off" },
};
// The server names a stay's day in Bosnian (server/business-today.ts); the screen translates it.
const stayDay: Record<string, string> = {
  Dolazak: msg("Dolazak"),
  Odlazak: msg("Odlazak"),
  Boravak: msg("Boravak"),
};

/**
 * "Danas", the business owner's first tab (Airbnb's Today in hosting mode, prototype v5 "danas"):
 * the requests that wait for a decision, today's agenda of the chosen business and its unread
 * inquiries, then a business that still lacks something. Only the server's own counts and rows;
 * deciding on a request happens in the business's calendar.
 */
export function BusinessToday({
  accountId,
  active,
  onAddBusiness,
}: {
  accountId: string;
  active: boolean;
  onAddBusiness: () => void;
}) {
  const { t, locale } = useI18n();
  const [choice, setChoice] = useState<string | null | undefined>(undefined);
  const [data, setData] = useState<BusinessTodayData | null>(null);
  const [facts, setFacts] = useState<AccountOverviewFacts | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = `ahibizz:today-business:${accountId}`;
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = sessionStorage.getItem(key);
    } catch {
      /* Selection remains available in this view. */
    }
    setChoice(businessUuid(saved) ? saved : null);
  }, [key]);

  // The overview names a business that still lacks something; without it the card is left out.
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    fetch("/api/account/overview", {
      cache: "no-store",
      credentials: "same-origin",
      mode: "same-origin",
      redirect: "error",
      headers: { "X-AhiBizz-Account-ID": accountId },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("unavailable");
        setFacts(readOverview(await response.json(), accountId));
      })
      .catch(() => {
        if (!controller.signal.aborted) setFacts(null);
      });
    return () => controller.abort();
  }, [active, accountId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retry repeats the authenticated read after a failure.
  useEffect(() => {
    if (!active || choice === undefined) return;
    let controller: AbortController | null = null;
    const load = async () => {
      if (document.visibilityState === "hidden") return;
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const res = await fetch(
          `/api/account/business-today${choice ? `?djelatnost=${choice}` : ""}`,
          {
            cache: "no-store",
            credentials: "same-origin",
            mode: "same-origin",
            redirect: "error",
            headers: { "X-AhiBizz-Account-ID": accountId },
            signal: current.signal,
          },
        );
        if (current.signal.aborted) return;
        if (choice && res.status === 404) {
          try {
            sessionStorage.removeItem(key);
          } catch {}
          setData(null);
          setChoice(null);
          return;
        }
        if (!res.ok) throw new Error("unavailable");
        const next: BusinessTodayData = await res.json();
        if (
          next.accountId !== accountId ||
          (choice && choice !== next.selectedId) ||
          !Array.isArray(next.businesses) ||
          !Array.isArray(next.agendas) ||
          !next.inquiries
        )
          throw new Error("invalid");
        if (!current.signal.aborted) {
          setData(next);
          setFailed(false);
          if (choice === null && next.selectedId) {
            try {
              sessionStorage.setItem(key, next.selectedId);
            } catch {}
            setChoice(next.selectedId);
          }
        }
      } catch {
        if (!current.signal.aborted) {
          setData(null);
          setFailed(true);
        }
      }
    };
    void load();
    const interval = window.setInterval(load, 60000);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", load);
    };
  }, [active, choice, accountId, key, retry]);

  const businessId = data?.selectedId ?? null;
  const changing = Boolean(choice && businessId && choice !== businessId);
  const pending = data?.agendas.filter((group) => group.pending > 0) ?? [];
  const pendingTotal = pending.reduce((sum, group) => sum + group.pending, 0);
  const incomplete = facts?.businessList.find((business) => business.gaps);
  function choose(id: string) {
    try {
      sessionStorage.setItem(key, id);
    } catch {}
    setChoice(id);
  }
  return (
    <div className={screen.screen} data-root-screen="today" aria-busy={!data && !failed}>
      <header className={screen.rootHead}>
        <h1 className={screen.big} tabIndex={-1}>
          {t("Danas")}
        </h1>
        <Link
          href={accountShortcuts.notifications}
          className={`${screen.round} ${screen.phoneOnly}`}
          aria-label={t("Obavijesti")}
          prefetch={false}
        >
          <Icon name="bell" />
          <UnreadDot placement="corner" />
        </Link>
      </header>

      {failed && (
        <div className={styles.state} role="alert">
          <span className={styles.stateIcon}>
            <Icon name="warning" />
          </span>
          <h2>{t("Pregled trenutno nije dostupan.")}</h2>
          <button type="button" className="button button-ink" onClick={() => setRetry(retry + 1)}>
            {t("Pokušaj ponovo")}
          </button>
        </div>
      )}

      {!failed && !data && <TodaySkeleton />}

      {!failed && data && !businessId && (
        <div className={styles.state}>
          <span className={styles.stateIcon}>
            <AccountIcon name="today" />
          </span>
          <h2>{t("Još nemaš djelatnost")}</h2>
          <p>{t("Dodaj djelatnost i ovdje ćeš vidjeti termine i zahtjeve za danas.")}</p>
          <button type="button" className="button button-ink" onClick={onAddBusiness}>
            {t("Dodaj djelatnost")}
          </button>
        </div>
      )}

      {!failed && data && businessId && (
        <>
          {data.businesses.length > 1 && (
            <fieldset className={styles.pills}>
              <legend className={screen.srOnly}>{t("Odaberi djelatnost")}</legend>
              {data.businesses.map((business) => (
                <button
                  key={business.id}
                  type="button"
                  aria-pressed={(choice ?? businessId) === business.id}
                  className="ui-pill"
                  onClick={() => choose(business.id)}
                >
                  <span dir="auto">{business.title}</span>
                </button>
              ))}
            </fieldset>
          )}
          <div aria-busy={changing} className={styles.body} data-changing={changing || undefined}>
            {pendingTotal > 0 && (
              <section className={screen.section} data-first="">
                <h2>{t("Za potvrdu · {count}", { count: pendingTotal })}</h2>
                {pending.map((group) => (
                  <PendingCard key={group.kind} group={group} businessId={businessId} />
                ))}
              </section>
            )}
            <section className={screen.section} data-first={pendingTotal > 0 ? undefined : ""}>
              <h2 className={styles.day}>{homeDayLine(new Date(), locale)}</h2>
              {data.agendas.map((group) => (
                <Agenda
                  key={group.kind}
                  group={group}
                  businessId={businessId}
                  businessTitle={
                    data.businesses.find((business) => business.id === businessId)?.title ?? ""
                  }
                  many={data.agendas.length > 1}
                />
              ))}
              {data.inquiries.threadId && (
                <Link
                  className={`${screen.card} ${screen.press} ${styles.inquiries}`}
                  href={businessInquiryPath(data.inquiries.threadId)}
                  prefetch={false}
                >
                  <span className={styles.inquiryIcon}>
                    <Icon name="message" />
                  </span>
                  <span className={styles.inquiryText}>{t("Nepročitani poslovni upiti")}</span>
                  <span className={styles.count}>{data.inquiries.count}</span>
                  <Icon name="chevron" className={styles.chevron} />
                </Link>
              )}
            </section>
            {incomplete && (
              <Link
                className={`${screen.card} ${screen.press} ${styles.complete}`}
                href={accountShortcuts.businesses}
                prefetch={false}
              >
                <span className={styles.completeIcon}>
                  <Icon name="shop" />
                </span>
                <span className={styles.completeText}>
                  <strong>{t("Dopuni djelatnost")}</strong>
                  <span>
                    {t("Djelatnost {title} još nije potpuna. Otvori je i dopuni što nedostaje.", {
                      title: `„${incomplete.title}“`,
                    })}
                  </span>
                </span>
                <span className="button button-ink button-small">{t("Dopuni")}</span>
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function PendingCard({ group, businessId }: { group: BusinessAgenda; businessId: string }) {
  const { t, locale } = useI18n();
  const href = ownerCalendarPath({
    businessId,
    kind: group.kind,
    ...(group.pendingDay ? { day: group.pendingDay } : {}),
  });
  return (
    <article className={`${screen.card} ${styles.request}`}>
      <div className={styles.requestHead}>
        <span className={styles.requestIcon}>
          <Icon name="calendar" />
        </span>
        <span className={styles.requestText}>
          <strong>{t(label[group.kind])}</strong>
          <span>{t("Zahtjevi čekaju da ih odobriš ili odbiješ u kalendaru.")}</span>
        </span>
        <RowPill kind="wait">{t("Na čekanju")}</RowPill>
      </div>
      <div className={styles.requestMeta}>
        <span>
          <Icon name="clock" />
          {group.pendingDay
            ? t("Prvi zahtjev: {date}", {
                date: localDate(`${group.pendingDay}T12:00:00Z`, locale),
              })
            : t("Za potvrdu")}
        </span>
        <strong className={styles.count}>{group.pending}</strong>
      </div>
      <Link href={href} prefetch={false} className="button button-primary button-block">
        {t("Otvori zahtjeve")}
      </Link>
    </article>
  );
}

function Agenda({
  group,
  businessId,
  businessTitle,
  many,
}: {
  group: BusinessAgenda;
  businessId: string;
  businessTitle: string;
  many: boolean;
}) {
  const { t } = useI18n();
  const href = ownerCalendarPath({ businessId, kind: group.kind });
  return (
    <div className={styles.agenda}>
      {many && <h3 className={styles.kind}>{t(label[group.kind])}</h3>}
      {group.total === 0 ? (
        <p className={styles.empty}>
          {t(emptyText[group.kind])}{" "}
          <Link href={href} prefetch={false} className={styles.link}>
            {t("Kalendar")}
          </Link>
        </p>
      ) : (
        <ul className={styles.entries}>
          {group.entries.map((entry) => {
            const mark = status[entry.status];
            return (
              <li key={entry.id}>
                <Link href={href} prefetch={false} className={styles.entry}>
                  <span className={styles.time}>
                    <strong dir="ltr">
                      {stayDay[entry.time] ? t(stayDay[entry.time] ?? "") : entry.time}
                    </strong>
                  </span>
                  <span className={styles.what}>
                    <strong dir="auto">{entry.name}</strong>
                    <span dir="auto">{businessTitle}</span>
                  </span>
                  {mark && <RowPill kind={mark.kind}>{t(mark.text)}</RowPill>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {group.total > group.entries.length && (
        <Link href={href} prefetch={false} className={styles.more}>
          {t("Prikaži sve")} <span className={styles.moreCount}>{group.total}</span>
          <Icon name="chevron" />
        </Link>
      )}
    </div>
  );
}

function TodaySkeleton() {
  return (
    <div aria-hidden="true" className={styles.skeleton}>
      <span className="ui-skeleton" />
      <span className="ui-skeleton" />
      <span className="ui-skeleton" />
    </div>
  );
}
