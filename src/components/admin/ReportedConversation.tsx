"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { localDate } from "../../lib/display-date";
import type { ReportedConversation as Reported } from "../../server/reported-conversation";
import { useI18n } from "../i18n/LocaleProvider";
import { Empty, Facts, kit, Note } from "./AdminKit";
import styles from "./reported-conversation.module.css";

const clock = new Intl.DateTimeFormat("en-GB-u-nu-latn", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Sarajevo",
});

/** Where the administration reads a reported conversation: the report's id, never the conversation's. */
export function reportedConversationPath(requestId: string) {
  return `/administracija/zahtjevi/razgovor/${requestId}`;
}
function photoPath(requestId: string, imageId: string, size: "full" | "thumb") {
  return `/api/admin/reported-conversations/${requestId}/images/${imageId}${size === "thumb" ? "/thumb" : ""}`;
}

/**
 * A reported conversation, for reading only (the owner's decision of 2026-12-12): who reported
 * it and why, then the messages in their order, each with who sent it and when, and its
 * photograph. There is no field to write in and nothing to delete.
 */
export function ReportedConversation({ conversation }: { conversation: Reported }) {
  const { t, locale } = useI18n();
  // Written the same on the server and in the browser: the app's own date, then a 24-hour time.
  const when = (value: string) => `${localDate(value, locale)} ${clock.format(new Date(value))}`;
  const { reporter, other, items } = conversation;
  const first = items[0];
  return (
    <div className={styles.layout}>
      <Note icon="shield">
        {t(
          "Ovaj razgovor vidiš samo zato što ga je prijavila osoba koja u njemu učestvuje. Možeš ga samo čitati. Svako otvaranje se bilježi.",
        )}
      </Note>
      <section className={kit.card}>
        <div className={kit.cardInner}>
          <Facts
            rows={[
              [
                t("Prijava od"),
                <span key="r" className={styles.person}>
                  <bdi>{reporter.name}</bdi>
                  <small>{reporter.email}</small>
                </span>,
              ],
              [t("Druga strana"), <bdi key="o">{other.name}</bdi>],
              ...(conversation.business
                ? [
                    [t("Djelatnost"), <bdi key="b">{conversation.business}</bdi>] satisfies [
                      ReactNode,
                      ReactNode,
                    ],
                  ]
                : []),
              [
                t("Prijavljeno"),
                <time key="t" dateTime={conversation.reportedAt}>
                  {when(conversation.reportedAt)}
                </time>,
              ],
            ]}
          />
          {conversation.details && (
            <>
              <h2 className={styles.label}>{t("Razlog prijave")}</h2>
              <p className={kit.quote} dir="auto">
                {conversation.details}
              </p>
            </>
          )}
        </div>
      </section>
      <section aria-labelledby="poruke-razgovora">
        <div className={kit.sectionHead}>
          <h2 id="poruke-razgovora">{t("Poruke")}</h2>
        </div>
        {conversation.older !== null && first && (
          <p className={styles.older}>
            <Link
              className="button button-small"
              href={`${reportedConversationPath(conversation.requestId)}?prije=${conversation.older}`}
              prefetch={false}
            >
              {t("Starije poruke")}
            </Link>
          </p>
        )}
        {items.length === 0 ? (
          <Empty
            title={t("U ovom razgovoru nema poruka.")}
            text={t("U njemu još niko nije pisao.")}
          />
        ) : (
          <ol className={styles.messages}>
            {items.map((item) => (
              <li key={item.id} className={styles.message} data-from={item.from}>
                <p className={styles.head}>
                  <strong>
                    <bdi>{item.from === "reporter" ? reporter.name : other.name}</bdi>
                  </strong>
                  {item.from === "reporter" && (
                    <span className={styles.mark}>{t("Podnosi prijavu")}</span>
                  )}
                  <time dateTime={item.createdAt}>{when(item.createdAt)}</time>
                </p>
                {item.image && (
                  <a
                    className={styles.photo}
                    href={photoPath(conversation.requestId, item.image.id, "full")}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {/* biome-ignore lint/performance/noImgElement: private to the report, never optimized or cached. */}
                    <img
                      src={photoPath(conversation.requestId, item.image.id, "thumb")}
                      alt={t("Fotografija u poruci")}
                      width={item.image.width}
                      height={item.image.height}
                      loading="lazy"
                      decoding="async"
                    />
                  </a>
                )}
                {item.body && (
                  <p className={styles.body} dir="auto">
                    {item.body}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
