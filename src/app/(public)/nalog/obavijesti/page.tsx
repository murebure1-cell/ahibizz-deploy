import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "../../../../components/EmptyState";
import { Icon } from "../../../../components/Icon";
import { PushPrompt } from "../../../../components/pwa/PushPrompt";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import {
  activityInboxPath,
  activityLabel,
  activityTarget,
  activityText,
  deviceNotificationSettingsPath,
} from "../../../../lib/activity";
import { businessUuid } from "../../../../lib/business-today";
import { bosnianDateTime } from "../../../../lib/display-date";
import { homePath } from "../../../../lib/front-page";
import { msg } from "../../../../lib/i18n/translate";
import { markActivityRead, readActivity } from "../../../../server/account-activity";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import styles from "./activity.module.css";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Obavijesti");
const login = (returnPath: string) => `/prijava?nastavi=${encodeURIComponent(returnPath)}`;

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

type Query = { stranica?: string | string[]; stavka?: string | string[]; pokusaj?: string };
export default async function ActivityPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requireOpen();
  const t = await getTranslator();
  const params = await searchParams;
  const selected = businessUuid(params.stavka) ? params.stavka.toLowerCase() : undefined;
  const page =
    typeof params.stranica === "string" && /^[1-9]\d{0,2}$/.test(params.stranica)
      ? Number(params.stranica)
      : 1;
  const result = await readActivity(await headers(), page, selected).catch((error: unknown) => {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(login(selected ? `${activityInboxPath}?stavka=${selected}` : activityInboxPath));
    return null;
  });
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
                    : "calendar";
  // As drawn (KomunikacijaApp, 2026-12-14): the unread ones under "Novo", the rest under "Ranije".
  const groups = result
    ? [
        { title: msg("Novo"), items: result.items.filter((item) => item.unread) },
        { title: msg("Ranije"), items: result.items.filter((item) => !item.unread) },
      ].filter((group) => group.items.length)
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
                {t("Pročitano")}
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
      <PushPrompt className={styles.pushPrompt} />
      {result && result.unread > 0 && (
        <p className={styles.count}>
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
          {groups.map((group) => (
            <section key={group.title} className={styles.group} aria-label={t(group.title)}>
              <h2>{t(group.title)}</h2>
              <ul className={styles.list} data-stagger="">
                {group.items.map((item) => (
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
                          <strong>{t(activityLabel(item))}</strong>
                          {item.kind === "suggestion" && (
                            <span className={styles.context}>{activityText(item, t)}</span>
                          )}
                          {item.kind !== "suggestion" &&
                            (item.businessTitle || item.subjectName) && (
                              <span className={styles.context}>
                                {[item.businessTitle, item.subjectName].filter(Boolean).join(" · ")}
                              </span>
                            )}
                          <time dateTime={new Date(item.happenedAt).toISOString()}>
                            {bosnianDateTime(item.happenedAt)}
                          </time>
                        </span>
                        {item.unread && (
                          <span className={styles.unread}>
                            <span className={styles.srOnly}>{t("Novo")}</span>
                          </span>
                        )}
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
              title={t("Sve je pročitano")}
              text={t("Nove poruke, termini i odluke administracije pojavit će se ovdje.")}
            />
          )}
          {(page > 1 || (page < 999 && result.hasMore)) && (
            <nav className={styles.pages} aria-label={t("Stranice obavijesti")}>
              {page > 1 && (
                <Link
                  className={styles.secondary}
                  href={`${activityInboxPath}?stranica=${page - 1}`}
                >
                  {t("Prethodna")}
                </Link>
              )}
              {page < 999 && result.hasMore && (
                <Link
                  className={styles.secondary}
                  href={`${activityInboxPath}?stranica=${page + 1}`}
                >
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
