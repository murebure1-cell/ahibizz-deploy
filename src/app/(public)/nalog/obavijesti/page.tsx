import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "../../../../components/EmptyState";
import { Icon } from "../../../../components/Icon";
import { PushPrompt } from "../../../../components/pwa/PushPrompt";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import {
  type ActivityGroup,
  activityGroups,
  activityInboxPath,
  activityLabel,
  activityTarget,
  activityText,
  deviceNotificationSettingsPath,
} from "../../../../lib/activity";
import { businessUuid } from "../../../../lib/business-today";
import { bosnianDateTime, recentDay } from "../../../../lib/display-date";
import { homePath } from "../../../../lib/front-page";
import { msg } from "../../../../lib/i18n/translate";
import { markActivityRead, readActivity } from "../../../../server/account-activity";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getLocale, getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import styles from "./activity.module.css";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Obavijesti");
const login = (returnPath: string) => `/prijava?nastavi=${encodeURIComponent(returnPath)}`;

/** The parts of the list, as in the Play app. */
const parts: [ActivityGroup | null, string][] = [
  [null, msg("Sve")],
  ["bookings", msg("Termini")],
  ["offers", msg("Akcije")],
  ["messages", msg("Poruke")],
];
const inbox = (group: ActivityGroup | undefined | null, page = 1) => {
  const query = new URLSearchParams();
  if (group) query.set("grupa", group);
  if (page > 1) query.set("stranica", String(page));
  return query.size ? `${activityInboxPath}?${query}` : activityInboxPath;
};
const zone = "Europe/Sarajevo";
const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: zone,
});
const day = new Intl.DateTimeFormat("en-CA", { timeZone: zone });

async function acknowledge(accountId: string, id?: string, version?: number) {
  "use server";
  let target = activityInboxPath;
  try {
    const row = await markActivityRead(
      await headers(),
      accountId,
      id && version !== undefined ? { id, version } : undefined,
    );
    if (row) target = activityTarget(row);
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(login(activityInboxPath));
    redirect(`${activityInboxPath}?pokusaj=1`);
  }
  redirect(target);
}

type Query = {
  stranica?: string | string[];
  stavka?: string | string[];
  grupa?: string | string[];
  pokusaj?: string;
};
export default async function ActivityPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requireOpen();
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const params = await searchParams;
  const selected = businessUuid(params.stavka) ? params.stavka.toLowerCase() : undefined;
  const page =
    typeof params.stranica === "string" && /^[1-9]\d{0,2}$/.test(params.stranica)
      ? Number(params.stranica)
      : 1;
  const group =
    typeof params.grupa === "string" && Object.hasOwn(activityGroups, params.grupa)
      ? (params.grupa as ActivityGroup)
      : undefined;
  const result = await readActivity(await headers(), page, selected, group).catch(
    (error: unknown) => {
      if (error instanceof AccountAccessError && [401, 403].includes(error.status))
        redirect(login(selected ? `${activityInboxPath}?stavka=${selected}` : activityInboxPath));
      return null;
    },
  );
  const icon = (kind: string) =>
    kind === "message" || kind === "support"
      ? "message"
      : kind === "reel"
        ? "play"
        : kind === "connection"
          ? "people"
          : kind === "social_post"
            ? "share"
            : kind === "offer"
              ? "qr"
              : kind === "job" || kind === "partnership"
                ? "people"
                : kind === "suggestion"
                  ? "bell"
                  : kind === "badge" || kind === "review"
                    ? "star"
                    : kind === "business"
                      ? "shop"
                      : "calendar";
  const now = new Date();
  const isToday = (at: string | Date) => day.format(new Date(at)) === day.format(now);
  const groups = result
    ? [
        { title: msg("Danas"), items: result.items.filter((item) => isToday(item.happenedAt)) },
        { title: msg("Ranije"), items: result.items.filter((item) => !isToday(item.happenedAt)) },
      ].filter((part) => part.items.length)
    : [];
  return (
    <main id="glavni-sadrzaj" className={`${rowStyles.screen} ${styles.page}`}>
      <ScreenBar title={t("Obavijesti")} backHref={homePath} backLabel={t("Početna")}>
        <span className={styles.barEnd}>
          {result && result.unread > 0 && (
            <form action={acknowledge.bind(null, result.accountId, undefined, undefined)}>
              <button
                type="submit"
                className={styles.barText}
                aria-label={t("Označi sve pročitano")}
              >
                {t("Označi sve")}
              </button>
            </form>
          )}
          <Link
            href={deviceNotificationSettingsPath}
            className={styles.barIcon}
            aria-label={t("Postavke")}
            title={t("Postavke")}
            prefetch={false}
          >
            <Icon name="sliders" />
          </Link>
        </span>
      </ScreenBar>
      <nav className={rowStyles.segment} aria-label={t("Vrste obavijesti")}>
        {parts.map(([key, label]) => (
          <Link
            key={label}
            href={inbox(key)}
            className={styles.part}
            aria-current={(group ?? null) === key ? "page" : undefined}
            prefetch={false}
            replace
          >
            {t(label)}
          </Link>
        ))}
      </nav>
      <PushPrompt className={styles.pushPrompt} />
      {result && result.unread > 0 && (
        <p className={styles.srOnly}>
          {t("{count} nepročitanih", { count: result.unread === 100 ? "99+" : result.unread })}
        </p>
      )}
      {params.pokusaj === "1" && (
        <p role="alert" className={styles.notice}>
          {t("Obavijest nije ažurirana. Pokušaj ponovo.")}
        </p>
      )}
      {!result ? (
        <p role="status" className={styles.notice}>
          {t("Obavijesti trenutno nisu dostupne. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
        </p>
      ) : (
        <>
          {groups.map((part) => (
            <section key={part.title} className={styles.group} aria-label={t(part.title)}>
              <h2>{t(part.title)}</h2>
              <ul className={styles.list} data-stagger="">
                {part.items.map((item) => (
                  <li key={item.id} data-selected={item.id === selected || undefined}>
                    <form action={acknowledge.bind(null, result.accountId, item.id, item.version)}>
                      <button
                        type="submit"
                        className={styles.event}
                        data-unread={item.unread || undefined}
                      >
                        <span className={styles.icon}>
                          <Icon name={icon(item.kind)} />
                        </span>
                        <span className={styles.content}>
                          <span className={styles.head}>
                            <strong>
                              {t(activityLabel(item))}
                              {item.unread && (
                                <span className={styles.unread}>
                                  <span className={styles.srOnly}>{t("Novo")}</span>
                                </span>
                              )}
                            </strong>
                            <time
                              dateTime={new Date(item.happenedAt).toISOString()}
                              title={bosnianDateTime(item.happenedAt)}
                            >
                              {isToday(item.happenedAt)
                                ? clock.format(new Date(item.happenedAt))
                                : recentDay(item.happenedAt, now, locale, { timeZone: zone })}
                            </time>
                          </span>
                          <span className={styles.context}>{activityText(item, t, locale)}</span>
                        </span>
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!result.items.length && (
            <EmptyState
              icon="bell"
              title={t(group ? "Ovdje nema obavijesti." : "Sve je pročitano")}
              text={t("Nove poruke, termini i odluke administracije pojavit će se ovdje.")}
            />
          )}
          {(page > 1 || (page < 999 && result.hasMore)) && (
            <nav className={styles.pages} aria-label={t("Stranice obavijesti")}>
              {page > 1 && (
                <Link className={styles.secondary} href={inbox(group, page - 1)}>
                  {t("Prethodna")}
                </Link>
              )}
              {page < 999 && result.hasMore && (
                <Link className={styles.secondary} href={inbox(group, page + 1)}>
                  {t("Sljedeća")}
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </main>
  );
}
