"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { helpTicketLabel } from "../../lib/help-center";
import { warningRedirectPath } from "../../lib/moderation";
import { reelPath } from "../../lib/reel-navigation";
import { type SupportSubject, supportQueueHeading } from "../../lib/support-requests";
import type { OpenSupportRequest } from "../../server/support-requests";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import {
  AdminTable,
  Avatar,
  Empty,
  Facts,
  Kind,
  type KindId,
  kit,
  Note,
  Pills,
  SidePanel,
  State,
  Who,
} from "./AdminKit";
import { reportedConversationPath } from "./ReportedConversation";
import styles from "./reported-conversation.module.css";

const subjectKinds: Record<SupportSubject, KindId> = {
  deletion: "report",
  person: "account",
  business: "business",
  review: "business",
  conversation: "investor",
  reel: "reel",
  warning: "account",
  help: "account",
};

type Action = (form: FormData) => Promise<void>;

/**
 * Zahtjevi i prijave (prototype "odobrenja/zahtjevi"): the open requests as a table with their
 * detail in the side panel. The forms post to the page's own server actions, as before: closing
 * a request, and the deletion of an account after its e-mail is typed again.
 */
export function SupportRequests({
  requests,
  operatorId,
  closeAction,
  eraseAction,
  deleteReportAction,
}: {
  requests: OpenSupportRequest[];
  operatorId: string;
  closeAction: Action;
  eraseAction: Action;
  /** Deletes a report of a conversation; the conversation can then no longer be opened. */
  deleteReportAction: Action;
}) {
  const t = useT();
  const [subject, setSubject] = useState<SupportSubject | "all">("all");
  const subjects = useMemo(() => [...new Set(requests.map((item) => item.subject))], [requests]);
  const list = subject === "all" ? requests : requests.filter((item) => item.subject === subject);
  const [openId, setOpenId] = useState<string | null>(null);
  const openIndex = openId ? list.findIndex((item) => item.id === openId) : -1;
  const opened = openIndex >= 0 ? list[openIndex] : undefined;
  const [shown, setShown] = useState<OpenSupportRequest | undefined>(opened);
  useEffect(() => {
    if (opened) setShown(opened);
  }, [opened]);
  const card = opened ?? shown;
  const about = (item: OpenSupportRequest) =>
    item.subject === "deletion"
      ? t("Cijeli nalog")
      : item.subject === "help"
        ? t(helpTicketLabel(item.reference))
        : item.warning
          ? `${item.warning.title} · ${t("Opomena {count} od 3", { count: item.warning.sequence })}`
          : item.review
            ? `${item.review.title} · ${item.review.rating}★`
            : item.reference;
  if (!requests.length)
    return (
      <Empty
        title={t("Nema otvorenih zahtjeva.")}
        text={t("Kad neko pošalje zahtjev ili prijavu, pojavi se ovdje.")}
      />
    );
  return (
    <>
      {subjects.length > 1 && (
        <div className={kit.toolbar}>
          <Pills
            label={t("Predmet")}
            row
            value={subject}
            onChange={setSubject}
            items={[
              { id: "all" as const, label: t("Sve"), count: requests.length },
              ...subjects.map((id) => ({
                id,
                label: t(supportQueueHeading(id)),
                count: requests.filter((item) => item.subject === id).length,
              })),
            ]}
          />
        </div>
      )}
      <AdminTable
        label={t("Zahtjevi i prijave")}
        selected={openId}
        onOpen={setOpenId}
        columns={[{ label: t("Predmet") }, { label: t("Od") }, { label: t("Odnosi se na") }]}
        rows={list.map((item) => ({
          key: item.id,
          name: `${t(supportQueueHeading(item.subject))}, ${item.name}`,
          first: (
            <button type="button" className={kit.bare} onClick={() => setOpenId(item.id)}>
              <Kind kind={subjectKinds[item.subject]}>{t(supportQueueHeading(item.subject))}</Kind>
              {item.resolved && (
                <span className={styles.handled}>
                  <State tone="ok">{t("Obrađeno")}</State>
                </span>
              )}
            </button>
          ),
          cells: [
            [<Who key="w" name={item.name} sub={item.email} />, t("Od")],
            [<bdi key="a">{about(item)}</bdi>, t("Odnosi se na")],
          ],
        }))}
      />
      <SidePanel
        open={opened !== undefined}
        label={
          opened
            ? t("{label}, {i} od {n}", {
                label: t("Zahtjevi i prijave"),
                i: openIndex + 1,
                n: list.length,
              })
            : null
        }
        onClose={() => setOpenId(null)}
        onPrevious={openIndex > 0 ? () => setOpenId(list[openIndex - 1]?.id ?? null) : null}
        onNext={
          openIndex >= 0 && openIndex < list.length - 1
            ? () => setOpenId(list[openIndex + 1]?.id ?? null)
            : null
        }
        footer={
          card && card.subject !== "deletion" && !card.resolved ? (
            <form action={closeAction}>
              <input type="hidden" name="operator" value={operatorId} />
              <input type="hidden" name="id" value={card.id} />
              <button className="button button-primary button-block" type="submit">
                <Icon name="check" />
                {t("Označi kao obrađeno")}
              </button>
            </form>
          ) : null
        }
      >
        {card && (
          <div key={card.id}>
            <div className={`${kit.who} ${kit.person}`}>
              <Avatar name={card.name} size={64} />
              <div className={kit.whoText}>
                <Kind kind={subjectKinds[card.subject]}>
                  {t(supportQueueHeading(card.subject))}
                </Kind>
                {card.resolved && <State tone="ok">{t("Obrađeno")}</State>}
                <h2>
                  <bdi>{card.name}</bdi>
                </h2>
                <p className={kit.panelSub}>{card.email}</p>
              </div>
            </div>
            <div className={kit.panelBlock}>
              <Facts rows={[[t("Odnosi se na"), <bdi key="a">{about(card)}</bdi>]]} />
            </div>
            {card.review && (
              <div className={kit.panelBlock}>
                <h3>{t("Recenzija")}</h3>
                <p className={kit.quote} dir="auto">
                  {card.review.text}
                </p>
              </div>
            )}
            {card.details && (
              <div className={kit.panelBlock}>
                <h3>{t("Poruka")}</h3>
                <p className={kit.quote} dir="auto">
                  {card.details}
                </p>
              </div>
            )}
            <div className={kit.panelBlock}>
              <div className={kit.stack}>
                {card.review && (
                  <Link
                    className="button button-block"
                    href={`/djelatnosti/${card.review.businessId}`}
                    prefetch={false}
                  >
                    {t("Otvori djelatnost s recenzijom")}
                  </Link>
                )}
                {card.subject === "reel" && (
                  <Link
                    className="button button-block"
                    href={reelPath(card.reference)}
                    prefetch={false}
                  >
                    {t("Otvori prijavljeni Reel")}
                  </Link>
                )}
                {card.subject === "conversation" && (
                  <Link
                    className="button button-block"
                    href={reportedConversationPath(card.id)}
                    prefetch={false}
                  >
                    {t("Otvori prijavljeni razgovor")}
                  </Link>
                )}
                {card.subject === "warning" && (
                  <Link
                    className="button button-block"
                    href={warningRedirectPath(card.reference)}
                    prefetch={false}
                  >
                    {t("Otvori opomene djelatnosti")}
                  </Link>
                )}
                {card.subject === "help" && (
                  <a
                    className="button button-block"
                    href={`mailto:${encodeURIComponent(card.email).replace("%40", "@")}?subject=Zahtjev%20AhiBizz`}
                  >
                    <Icon name="mail" />
                    {t("Odgovori emailom")}
                  </a>
                )}
              </div>
            </div>
            {card.subject === "deletion" && (
              <div className={kit.panelBlock}>
                <h3>{t("Obradi zahtjev za brisanje")}</h3>
                <Note tone="wait" icon="warning">
                  {t(
                    "Provjeri vlasništvo naloga. Obrada trajno uklanja pristup i lične podatke. Evidencija potvrđenih uplata i obrada zahtjeva se čuvaju.",
                  )}
                </Note>
                <form action={eraseAction} className={kit.form}>
                  <input type="hidden" name="operator" value={operatorId} />
                  <input type="hidden" name="request" value={card.id} />
                  <label className={kit.field}>
                    <span className={kit.fieldLabel}>{t("Upiši email naloga")}</span>
                    <input
                      className={kit.input}
                      name="confirmation"
                      type="email"
                      autoComplete="off"
                      maxLength={254}
                      required
                    />
                  </label>
                  <button className="button button-danger button-block" type="submit">
                    {t("Trajno obriši nalog")}
                  </button>
                </form>
              </div>
            )}
            {card.subject === "conversation" && (
              <p className={kit.quiet}>
                {t(
                  "Razgovor se otvara samo za čitanje. Svako otvaranje se bilježi. Može se otvoriti i kad je prijava obrađena, sve dok je ne obrišeš.",
                )}
              </p>
            )}
            {card.subject === "conversation" && (
              <div className={kit.panelBlock}>
                <h3>{t("Obriši prijavu razgovora")}</h3>
                <p className={kit.quiet}>
                  {t(
                    "Poslije brisanja administracija više ne može otvoriti ovaj razgovor. Poruke ostaju učesnicima.",
                  )}
                </p>
                <form action={deleteReportAction} className={kit.form}>
                  <input type="hidden" name="operator" value={operatorId} />
                  <input type="hidden" name="id" value={card.id} />
                  <label className={styles.confirm}>
                    <input type="checkbox" name="confirm" required />
                    <span>{t("Potvrđujem trajno brisanje ove prijave razgovora.")}</span>
                  </label>
                  <button className={`button button-block ${kit.dangerOutline}`} type="submit">
                    {t("Trajno obriši prijavu razgovora")}
                  </button>
                </form>
              </div>
            )}
            <p className={kit.keysHint}>
              {t("Esc zatvara, a strelice lijevo i desno prelaze na prethodnu i sljedeću.")}
            </p>
          </div>
        )}
      </SidePanel>
    </>
  );
}
