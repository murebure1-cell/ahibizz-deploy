import Link from "next/link";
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
  investorStatusPill,
} from "../../lib/investment";
import { getLocale, getTranslator } from "../../server/i18n";
import { Row, RowGroup, RowPill, rowStyles } from "../ui/Rows";
import { AdminScreen, AdminTable, Empty, ErrorBox, Note, State, type Tone, Who } from "./AdminKit";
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
          <p className={styles.notice} data-bad="" role="alert">
            {t("Prijave trenutno nisu dostupne.")}
          </p>
        ) : (
          <p className={styles.empty}>{t("Ove prijave više nema.")}</p>
        )}
      </AdminScreen>
    );
  const mail = `mailto:${encodeURIComponent(application.email).replace("%40", "@")}`;
  return (
    <AdminScreen
      title={t("Prijava investitora")}
      backHref={investorListPath(application.status)}
      backLabel={t("Nazad")}
      design="investor-application"
      detail
    >
      <Notice notice={notice} />
      <RowGroup title={t("Podaci iz prijave")}>
        <Row
          title={t("Ime i prezime")}
          sub={<span dir="auto">{application.name}</span>}
          end={
            <RowPill kind={investorStatusPill[application.status]}>
              {t(investorStatusLabel(application.status))}
            </RowPill>
          }
        />
        <Row title={t("Email")} sub={<span dir="ltr">{application.email}</span>} />
        <Row title={t("Telefon")} sub={<span dir="ltr">{application.phone}</span>} />
        <Row title={t("Grad")} sub={<span dir="auto">{application.town}</span>} />
        <Row title={t("Okvirni iznos")} sub={t(investmentAmountLabel(application.amount))} />
        <Row
          title={t("Modeli koji te zanimaju")}
          sub={application.models.map((id) => t(investmentModelName(id))).join(", ")}
        />
        <Row title={t("Poslano")} sub={localDate(application.createdAt, locale)} />
        <Row title={t("Saglasnost za kontakt")} sub={localDate(application.consentAt, locale)} />
        {application.updatedAt && (
          <Row
            title={t("Zadnja izmjena")}
            sub={
              <>
                {localDate(application.updatedAt, locale)}
                {application.updatedBy && (
                  <>
                    {" · "}
                    <span dir="auto">{application.updatedBy}</span>
                  </>
                )}
              </>
            }
          />
        )}
      </RowGroup>
      <p className={styles.link}>
        <a className="text-link" href={mail}>
          {t("Piši emailom")}
        </a>
      </p>

      <form action={save} className={styles.form}>
        <input type="hidden" name="operator" value={operatorId} />
        <input type="hidden" name="id" value={application.id} />
        <label htmlFor="investor-status">{t("Stanje prijave")}</label>
        <select id="investor-status" name="status" defaultValue={application.status}>
          {investorStatuses.map((item) => (
            <option key={item.id} value={item.id}>
              {t(item.label)}
            </option>
          ))}
        </select>
        <label htmlFor="investor-note">{t("Bilješka administracije")}</label>
        <textarea
          id="investor-note"
          name="note"
          rows={4}
          maxLength={investorLimits.note}
          defaultValue={application.note}
          aria-describedby="investor-note-hint"
        />
        <small id="investor-note-hint">{t("Bilješku vidi samo administracija.")}</small>
        <button className="button button-primary" type="submit">
          {t("Sačuvaj")}
        </button>
      </form>

      <details className={styles.remove}>
        <summary>{t("Obriši prijavu")}</summary>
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
          <button className={`button ${styles.danger}`} type="submit">
            {t("Trajno obriši prijavu")}
          </button>
        </form>
      </details>
    </AdminScreen>
  );
}
