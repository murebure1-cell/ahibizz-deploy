import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "../../../../components/EmptyState";
import { Icon } from "../../../../components/Icon";
import {
  activityInboxPath,
  activityLabel,
  activityTarget,
  deviceNotificationSettingsPath,
} from "../../../../lib/activity";
import { businessUuid } from "../../../../lib/business-today";
import { bosnianDateTime } from "../../../../lib/display-date";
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
    kind === "message"
      ? "message"
      : kind === "reel"
        ? "play"
        : kind === "connection"
          ? "people"
          : kind === "social_post"
            ? "share"
            : "calendar";
  const groups = result
    ? [
        { key: "novo", title: t("Novo"), items: result.items.filter((item) => item.unread) },
        { key: "ranije", title: t("Ranije"), items: result.items.filter((item) => !item.unread) },
      ].filter((group) => group.items.length)
    : [];
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      {/* As drawn (prototype v5, Obavijesti): back and the settings in a bar, the big title,
          "Označi sve pročitano" as a link, then the rows grouped into Novo and Ranije. */}
      <div className={styles.bar}>
        <Link href="/nalog" className="ui-round" aria-label={t("Moj nalog")}>
          <Icon name="chevron" data-back="" />
        </Link>
        <Link
          href={deviceNotificationSettingsPath}
          className="ui-round"
          aria-label={t("Postavke")}
          prefetch={false}
        >
          <Icon name="sliders" />
        </Link>
      </div>
      <h1 className={styles.title}>{t("Obavijesti")}</h1>
      {params.pokusaj === "1" && (
        <p role="alert" className={styles.alert}>
          {t("Obavijest nije ažurirana. Pokušaj ponovo.")}
        </p>
      )}
      {!result ? (
        <p role="status" className={styles.empty}>
          {t("Obavijesti trenutno nisu dostupne.")}
        </p>
      ) : (
        <>
          {result.unread > 0 && (
            <form action={acknowledge.bind(null, result.accountId, undefined, undefined)}>
              <button type="submit" className={`button-link ${styles.readAll}`}>
                {t("Označi sve pročitano")}
              </button>
            </form>
          )}
          {groups.length ? (
            groups.map((group) => (
              <section
                key={group.key}
                className={styles.group}
                aria-labelledby={`obavijesti-${group.key}`}
              >
                <h2 id={`obavijesti-${group.key}`}>{group.title}</h2>
                <ul className={styles.list} data-stagger="">
                  {group.items.map((item) => (
                    <li key={item.id} data-selected={item.id === selected || undefined}>
                      <form
                        action={acknowledge.bind(null, result.accountId, item.id, item.version)}
                      >
                        <button
                          type="submit"
                          className={styles.event}
                          data-unread={item.unread || undefined}
                        >
                          <span className={styles.icon} aria-hidden="true">
                            <Icon name={icon(item.kind)} />
                          </span>
                          <span className={styles.content}>
                            <strong>{t(activityLabel(item))}</strong>
                            {(item.businessTitle || item.subjectName) && (
                              <span className={styles.context}>
                                {[item.businessTitle, item.subjectName].filter(Boolean).join(" · ")}
                              </span>
                            )}
                            <time dateTime={new Date(item.happenedAt).toISOString()}>
                              {bosnianDateTime(item.happenedAt)}
                            </time>
                          </span>
                          <Icon name="chevron" className={styles.arrow} />
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          ) : (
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
