import Link from "next/link";
import type { ReactNode } from "react";
import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  type InvestorApplication,
  type InvestorCounts,
  type InvestorStatus,
  investmentAmountLabel,
  investmentModelName,
  investmentPage,
  investmentPaths,
  investorDetailPath,
  investorLimits,
  investorListPath,
  investorStatuses,
  investorStatusLabel,
} from "../../lib/investment";
import { getLocale, getTranslator } from "../../server/i18n";
import { Icon } from "../Icon";
import {
  AdminScreen,
  AdminTable,
  Avatar,
  Empty,
  ErrorBox,
  Facts,
  Note,
  State,
  type Tone,
  Who,
} from "./AdminKit";
import { InvestorSearch, type InvestorSearchAction } from "./InvestorSearch";
import styles from "./investor-applications.module.css";
import kit from "./kit.module.css";

type Action = (form: FormData) => Promise<void>;

/** The state's dot, as the prototype draws it: new waits, accepted is done. */
const statusTone: Record<InvestorStatus, Tone | undefined> = {
  new: "wait",
  contacted: "ok",
  accepted: "ok",
  declined: undefined,
};

/** What the pages say after an action, by the word in the address. */
export const investorNotices = {
  sacuvano: { text: msg("Sačuvano."), bad: false },
  obrisano: { text: msg("Prijava je obrisana."), bad: false },
  potvrdi: { text: msg("Za brisanje označi potvrdu."), bad: true },
  provjeri: { text: msg("Izmjena nije sačuvana. Provjeri prijavu i pokušaj ponovo."), bad: true },
} as const;
export type InvestorNotice = keyof typeof investorNotices;
export function investorNotice(value: unknown): InvestorNotice | null {
  return typeof value === "string" && Object.hasOwn(investorNotices, value)
    ? (value as InvestorNotice)
    : null;
}

async function Notice({ notice }: { notice: InvestorNotice | null }) {
  if (!notice) return null;
  const t = await getTranslator();
  const { text, bad } = investorNotices[notice];
  return (
    <div className={styles.gap}>
      <Note
        tone={bad ? "error" : "ok"}
        icon={bad ? "warning" : "check"}
        role={bad ? "alert" : "status"}
      >
        {t(text)}
      </Note>
    </div>
  );
}

/**
 * The administration's list of investors' applications (AHI Investment, first phase): how many
 * are new, a search by the e-mail address of an application, one state at a time with the
 * oldest first, and the way to each. A row names the person and the address, so one is found
 * without opening every application. The screen is not drawn yet; it is built from the list
 * screens' own rows, like the lists beside it.
 */
export async function InvestorApplicationList({
  status,
  page,
  data,
  find,
  notice = null,
}: {
  status: InvestorStatus;
  /** The page of the list, from 1. */
  page: number;
  data: {
    applications: InvestorApplication[];
    more: boolean;
    counts: InvestorCounts;
    operatorId: string;
  } | null;
  /** Finds the applications sent from one address (the page's own server action). */
  find: InvestorSearchAction;
  notice?: InvestorNotice | null;
}) {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  return (
    <AdminScreen
      title={t("Prijave investitora")}
      description={t(
        "AHI Investment, prva faza: ko se javio i šta ga zanima. Kroz AhiBizz se ne uplaćuje novac.",
      )}
      backHref="/administracija"
      backLabel={t("Nazad")}
      design="investor-applications"
    >
      {!data ? (
        <ErrorBox text={t("Prijave trenutno nisu dostupne.")} />
      ) : (
        <>
          <Note>{t(investmentPage.notice)}</Note>
          <Notice notice={notice} />
          <div className={`${kit.toolbar} ${styles.bar}`}>
            <nav className={kit.pills} data-row="" aria-label={t("Stanje prijave")}>
              {investorStatuses.map((item) => (
                <Link
                  key={item.id}
                  className={kit.pill}
                  href={investorListPath(item.id)}
                  aria-current={item.id === status ? "page" : undefined}
                  prefetch={false}
                >
                  {t(item.label)} <b>{data.counts[item.id]}</b>
                </Link>
              ))}
            </nav>
            <InvestorSearch find={find} operatorId={data.operatorId} />
          </div>
          {data.applications.length ? (
            <AdminTable
              label={t(investorStatusLabel(status))}
              columns={[
                { label: t("Ime") },
                { label: t("Grad") },
                { label: t("Okvirni iznos") },
                { label: t("Modeli") },
                { label: t("Poslano") },
                { label: t("Stanje") },
              ]}
              rows={data.applications.map((item) => ({
                key: item.id,
                name: item.name,
                href: investorDetailPath(item.id),
                first: (
                  <Who
                    name={item.name}
                    sub={<span dir="ltr">{item.email}</span>}
                    href={investorDetailPath(item.id)}
                  />
                ),
                cells: [
                  [<bdi key="g">{item.town}</bdi>, t("Grad")],
                  [
                    <span key="i" className={kit.quiet}>
                      {t(investmentAmountLabel(item.amount))}
                    </span>,
                    t("Okvirni iznos"),
                  ],
                  [
                    <span key="m">
                      {item.models.map((id) => t(investmentModelName(id))).join(", ")}
                    </span>,
                    t("Modeli"),
                  ],
                  [
                    <span key="p" className={kit.quiet}>
                      {localDate(item.createdAt, locale)}
                    </span>,
                    t("Poslano"),
                  ],
                  [
                    <State key="s" tone={statusTone[item.status]}>
                      {t(investorStatusLabel(item.status))}
                    </State>,
                    t("Stanje"),
                  ],
                ],
              }))}
            />
          ) : (
            <Empty
              icon="chart"
              title={t("Nema prijava u ovom stanju.")}
              text={t("Prijavu šalje investitor sa stranice AHI Investment.")}
            />
          )}
          {(page > 1 || data.more) && (
            <nav className={kit.pager} aria-label={t("Stranice prijava")}>
              {page > 1 && (
                <Link
                  className="button button-small"
                  href={investorListPath(status, page - 1)}
                  prefetch={false}
                >
                  {t("Prethodna")}
                </Link>
              )}
              {data.more && (
                <Link
                  className="button button-small"
                  href={investorListPath(status, page + 1)}
                  prefetch={false}
                >
                  {t("Sljedeća")}
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </AdminScreen>
  );
}

/**
 * One application: what the person sent, the state and the administration's own note, and
 * deleting it for good, which is confirmed on the page itself and never in a browser dialog.
 * Nothing here sends an e-mail; "Piši emailom" opens the administrator's own mail program.
 */
export async function InvestorApplicationDetail({
  application,
  unavailable = false,
  operatorId,
  save,
  remove,
  notice = null,
}: {
  /** Null when there is no such application (deleted, or never was). */
  application: InvestorApplication | null;
  /** True when it could not be read: that is said, and never that it is gone. */
  unavailable?: boolean;
  operatorId: string;
  save: Action;
  remove: Action;
  notice?: InvestorNotice | null;
}) {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  if (!application || unavailable)
    return (
      <AdminScreen
        title={t("Prijava investitora")}
        backHref={investmentPaths.admin}
        backLabel={t("Nazad")}
        design="investor-application"
        detail
      >
        {unavailable ? (
          <ErrorBox text={t("Prijave trenutno nisu dostupne.")} />
        ) : (
          <Empty icon="doc" title={t("Ove prijave više nema.")} />
        )}
      </AdminScreen>
    );
  const mail = `mailto:${encodeURIComponent(application.email).replace("%40", "@")}`;
  const facts: [ReactNode, ReactNode][] = [
    [t("Ime i prezime"), <bdi key="n">{application.name}</bdi>],
    [
      t("Email"),
      <span key="e" dir="ltr">
        {application.email}
      </span>,
    ],
    [
      t("Telefon"),
      <span key="p" dir="ltr">
        {application.phone}
      </span>,
    ],
    [t("Grad"), <bdi key="g">{application.town}</bdi>],
    [t("Okvirni iznos"), t(investmentAmountLabel(application.amount))],
    [
      t("Modeli koji te zanimaju"),
      <span key="m" className={styles.models}>
        {application.models.map((id) => (
          <span key={id}>{t(investmentModelName(id))}</span>
        ))}
      </span>,
    ],
    [t("Poslano"), localDate(application.createdAt, locale)],
    [t("Saglasnost za kontakt"), localDate(application.consentAt, locale)],
  ];
  if (application.updatedAt)
    facts.push([
      t("Zadnja izmjena"),
      <span key="z">
        {localDate(application.updatedAt, locale)}
        {application.updatedBy && (
          <>
            {" · "}
            <bdi>{application.updatedBy}</bdi>
          </>
        )}
      </span>,
    ]);
  return (
    <AdminScreen
      title={t("Prijava investitora")}
      backHref={investorListPath(application.status)}
      backLabel={t("Nazad")}
      design="investor-application"
      detail
    >
      <Notice notice={notice} />
      <div className={styles.detail}>
        <section className={styles.sheet} aria-labelledby="investitor-ime">
          <div className={styles.person}>
            <Avatar name={application.name} size={64} />
            <div className={kit.whoText}>
              <span>
                <State tone={statusTone[application.status]}>
                  {t(investorStatusLabel(application.status))}
                </State>
              </span>
              <h2 id="investitor-ime">
                <bdi>{application.name}</bdi>
              </h2>
              <span>{t("Prijava investitora")}</span>
            </div>
          </div>
          <Note>
            {t("Prijava nije ugovor ni obaveza ulaganja. Kroz AhiBizz se ne uplaćuje novac.")}
          </Note>
          <Facts rows={facts} />
        </section>

        <div className={styles.side}>
          <form action={save} className={styles.sheet}>
            <input type="hidden" name="operator" value={operatorId} />
            <input type="hidden" name="id" value={application.id} />
            <fieldset className={styles.choice}>
              <legend>{t("Stanje prijave")}</legend>
              {investorStatuses.map((item) => (
                <label key={item.id}>
                  <input
                    type="radio"
                    name="status"
                    value={item.id}
                    defaultChecked={application.status === item.id}
                  />
                  <span>{t(item.label)}</span>
                </label>
              ))}
            </fieldset>
            <label className={kit.field} htmlFor="investor-note">
              <span className={kit.fieldLabel}>{t("Bilješka administracije")}</span>
              <textarea
                id="investor-note"
                className={`${kit.input} ${styles.note}`}
                name="note"
                rows={4}
                maxLength={investorLimits.note}
                defaultValue={application.note}
                aria-describedby="investor-note-hint"
              />
              <small id="investor-note-hint" className={kit.quiet}>
                {t("Bilješku vidi samo administracija.")}
              </small>
            </label>
            <div>
              <button className="button button-ink" type="submit">
                {t("Sačuvaj")}
              </button>
            </div>
          </form>

          <a className={`button ${styles.mail}`} href={mail}>
            <Icon name="mail" />
            {t("Piši emailom")}
          </a>

          <details className={styles.remove}>
            <summary>
              <Icon name="trash" />
              {t("Obriši prijavu")}
            </summary>
            <p>
              {t(
                "Brisanje je trajno: prijava i bilješka nestaju i ne mogu se vratiti. Radi se na zahtjev osobe koja je prijavu poslala.",
              )}
            </p>
            <form action={remove}>
              <input type="hidden" name="operator" value={operatorId} />
              <input type="hidden" name="id" value={application.id} />
              <label>
                <input type="checkbox" name="confirm" required />
                <span>{t("Potvrđujem trajno brisanje ove prijave.")}</span>
              </label>
              <button className={`button ${kit.dangerOutline}`} type="submit">
                {t("Trajno obriši prijavu")}
              </button>
            </form>
          </details>
        </div>
      </div>
    </AdminScreen>
  );
}
