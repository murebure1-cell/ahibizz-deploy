"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  type AccountHome as AccountHomeData,
  agoText,
  bookingText,
  waitingText,
} from "../../lib/account-home";
import type { AccountOverviewFacts } from "../../lib/account-overview";
import { accountSectionPath } from "../../lib/account-return";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { categoryKind } from "../../lib/category-look";
import { localDate } from "../../lib/display-date";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { localNumber } from "../../lib/number-format";
import { ownBusinessState } from "../../lib/own-businesses";
import { membershipLapsedText, membershipPath, packageName } from "../../lib/packages";
import { categoryIcons } from "../directory/category-icons";
import { useI18n } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { phCalendarBlank, phChatCircle, phHeart, phPlus, phStar } from "../ph-icons";
import { PanelFigures, PanelGroup, PanelHead, PanelItem, panel } from "../ui/Panel";
import styles from "./account-home.module.css";

const waitingIcon = { message: phChatCircle, request: phCalendarBlank, review: phStar } as const;

/**
 * "Pregled" on a computer (drawing of 2026-12-23): this week's numbers, what waits for the member,
 * and her businesses. Everything else of the phone's "Moj profil" is in the side menu or the
 * avatar's menu. Without a business there are no numbers, only what is hers.
 */
export function AccountHome({
  accountId,
  name,
  facts,
  error,
}: {
  accountId: string;
  name: string;
  facts: AccountOverviewFacts | null;
  error?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const lead = facts && [
    facts.package && packageName(facts.package),
    facts.businesses > 0 &&
      (facts.businessLimit === null
        ? t(
            bosnianForm(
              facts.businesses,
              msg("{count} djelatnost"),
              msg("{count} djelatnosti"),
              msg("{count} djelatnosti"),
            ),
            { count: facts.businesses },
          )
        : t("{count} od {limit} djelatnosti", {
            count: facts.businesses,
            limit: facts.businessLimit,
          })),
    facts.freeUntil && `${t("besplatno do")} ${localDate(facts.freeUntil, locale)}`,
  ];
  return (
    <div className={styles.page} data-design="account-summary">
      <PanelHead
        title={t("Selam, {name}", { name: name.trim().split(/\s+/)[0] ?? "" })}
        lead={lead?.filter(Boolean).join(" · ")}
      >
        <Link
          href={`/ljudi/${encodeURIComponent(accountId)}`}
          prefetch={false}
          className={panel.quiet}
        >
          {t("Pogledaj svoj profil")}
        </Link>
      </PanelHead>
      {error}
      {facts?.home ? (
        <HomeLists facts={facts} home={facts.home} />
      ) : (
        !error && <LoadingSkeleton label={t("Učitavanje…")} />
      )}
    </div>
  );
}

function HomeLists({ facts, home }: { facts: AccountOverviewFacts; home: AccountHomeData }) {
  const { t, locale } = useI18n();
  const now = new Date();
  const number = (value: number) => localNumber(locale, value);
  const incomplete = facts.businessList.filter((business) => business.gaps);
  const waiting = home.waiting.map((row) => {
    const { title, sub } = waitingText(row, now, locale, t);
    return (
      <PanelItem
        key={`${row.kind}:${row.at}:${row.href}`}
        icon={waitingIcon[row.kind]}
        title={<bdi>{title}</bdi>}
        sub={row.kind === "message" ? <bdi>{sub}</bdi> : sub}
        end={<time dateTime={row.at}>{agoText(row.at, now, locale, t)}</time>}
        href={row.href}
      />
    );
  });
  if (!home.week)
    return (
      <div className={styles.lists}>
        <PanelGroup title={t("Moj AhiBizz")}>
          {waiting.length > 0 ? (
            waiting
          ) : (
            <PanelItem
              icon={phChatCircle}
              title={t("Poruke")}
              sub={t("Nema novih poruka")}
              href={accountSectionPath("messages")}
            />
          )}
          <PanelItem
            icon={phCalendarBlank}
            title={facts.nextAppointment ? t("Sljedeći termin") : t("Termini i rezervacije")}
            sub={
              facts.nextAppointment
                ? bookingText(facts.nextAppointment, now, locale, t)
                : t("Nemaš zakazanih termina")
            }
            href={accountShortcuts.appointments}
          />
          <PanelItem icon={phHeart} title={t("Sačuvano")} href={accountShortcuts.saved} />
        </PanelGroup>
        <PanelGroup title={t("Moje djelatnosti")}>
          <PanelItem
            icon={phPlus}
            title={t("Objavi djelatnost")}
            sub={
              facts.package === "basic" && facts.freeUntil
                ? t("Besplatno 12 mjeseci uz Basic")
                : undefined
            }
            href={accountShortcuts.newBusiness}
          />
        </PanelGroup>
      </div>
    );
  const { week } = home;
  const shownRequests = home.waiting.filter((row) => row.kind === "request").length;
  return (
    <>
      <PanelFigures
        label={t("Statistika")}
        figures={[
          {
            id: "views",
            label: t("Pregledi djelatnosti"),
            value: number(week.views),
            note: t("ove sedmice"),
          },
          ...(week.contacts === null
            ? []
            : [
                {
                  id: "contacts",
                  label: t("Pozivi i poruke"),
                  value: number(week.contacts),
                  note: t("ove sedmice"),
                },
              ]),
          {
            id: "bookings",
            label: t("Novi termini"),
            value: number(week.bookings),
            note: t("ove sedmice"),
          },
          ...(facts.sponsored && facts.credits !== undefined
            ? [
                {
                  id: "credits",
                  label: t("Ahi krediti"),
                  value: facts.credits === "unlimited" ? "∞" : number(facts.credits),
                  note: t("na stanju"),
                },
              ]
            : []),
        ]}
      />
      <div className={styles.lists}>
        <PanelGroup title={t("Čeka tebe")}>
          {waiting}
          {home.requests > shownRequests && (
            <PanelItem
              plain
              title={t("Svi zahtjevi: {count}", { count: number(home.requests) })}
              href={accountShortcuts.appointments}
            />
          )}
          {waiting.length === 0 && (
            <p className={panel.empty}>{t("Ništa ne čeka. Sve je riješeno.")}</p>
          )}
        </PanelGroup>
        <div>
          <PanelGroup title={t("Moje djelatnosti")}>
            {home.businesses.map((business) => (
              <PanelItem
                key={business.id}
                icon={categoryIcons[categoryKind(business.category)]}
                title={<bdi>{business.title}</bdi>}
                sub={t(
                  ownBusinessState({
                    status: business.status,
                    suspended: business.suspended || undefined,
                    pendingMedia: business.changes,
                  }).text,
                )}
                href={accountShortcuts.businesses}
              />
            ))}
            {facts.businesses > home.businesses.length && (
              <PanelItem plain title={t("Sve djelatnosti")} href={accountShortcuts.businesses} />
            )}
          </PanelGroup>
          {incomplete.length === 1 && (
            <p className={panel.note}>
              {t("Djelatnost {title} još nije potpuna. Otvori je i dopuni što nedostaje.", {
                title: `„${incomplete[0]?.title}“`,
              })}
            </p>
          )}
          {incomplete.length > 1 && (
            <p className={panel.note}>
              {t("Nepotpune djelatnosti: {count}. Otvori svaku i dopuni što nedostaje.", {
                count: incomplete.length,
              })}
            </p>
          )}
          {facts.membershipLapsed && (
            <p className={panel.note}>
              {t(membershipLapsedText)}{" "}
              <Link href={membershipPath} prefetch={false} className={panel.inline}>
                {t("Moja članarina")}
              </Link>
            </p>
          )}
        </div>
      </div>
    </>
  );
}
