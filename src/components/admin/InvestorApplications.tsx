import Link from "next/link";
import { adminSectionPath } from "../../lib/admin-navigation";
import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  type InvestorApplication,
  type InvestorCounts,
  type InvestorStatus,
  investmentAmountLabel,
  investmentModelName,
  investmentPaths,
  investorDetailPath,
  investorLimits,
  investorListPath,
  investorStatuses,
  investorStatusLabel,
  investorStatusPill,
} from "../../lib/investment";
import { getLocale, getTranslator } from "../../server/i18n";
import { Row, RowGroup, RowPill, rowStyles, ScreenBar } from "../ui/Rows";
import table from "./admin-table.module.css";
import { InvestorSearch, type InvestorSearchAction } from "./InvestorSearch";
import styles from "./investor-applications.module.css";

type Action = (form: FormData) => Promise<void>;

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
    <p className={styles.notice} data-bad={bad ? "" : undefined} role={bad ? "alert" : "status"}>
      {t(text)}
    </p>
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
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="investor-applications">
      <ScreenBar
        title={t("Prijave investitora")}
        backHref={adminSectionPath("system")}
        backLabel={t("Alati")}
      />
      {!data ? (
        <p className={styles.notice} data-bad="" role="alert">
          {t("Prijave trenutno nisu dostupne. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
        </p>
      ) : (
        <>
          <p className={rowStyles.lead}>{t("Nove prijave: {count}", { count: data.counts.new })}</p>
          <Notice notice={notice} />
          <InvestorSearch find={find} operatorId={data.operatorId} />
          <nav className={styles.states} aria-label={t("Stanje prijave")}>
            {investorStatuses.map((item) => (
              <Link
                key={item.id}
                href={investorListPath(item.id)}
                aria-current={item.id === status ? "page" : undefined}
                prefetch={false}
              >
                {t(item.label)} <span>{data.counts[item.id]}</span>
              </Link>
            ))}
          </nav>
          {data.applications.length ? (
            <ul
              className={`${table.box} ${table.inset}`}
              aria-label={t(investorStatusLabel(status))}
            >
              <li className={`${table.tr} ${table.th}`} aria-hidden="true">
                <span className={table.c}>{t("Investitor")}</span>
                <span className={table.c}>{t("Okvirni iznos")}</span>
                <span className={table.fix}>{t("Poslano")}</span>
                <span className={table.end} />
              </li>
              {data.applications.map((item) => (
                <li key={item.id} className={table.tr}>
                  <span className={table.c}>
                    <b dir="auto">{item.name}</b>
                    <small>
                      <span dir="ltr">{item.email}</span> · <span dir="auto">{item.town}</span>
                    </small>
                  </span>
                  <span className={table.c}>{t(investmentAmountLabel(item.amount))}</span>
                  <span className={table.fix}>{localDate(item.createdAt, locale)}</span>
                  <span className={table.end}>
                    <Link
                      className={styles.open}
                      href={investorDetailPath(item.id)}
                      prefetch={false}
                      aria-label={`${t("Otvori")}: ${item.name}`}
                    >
                      {t("Otvori")}
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.empty}>{t("Nema prijava u ovom stanju.")}</p>
          )}
          {(page > 1 || data.more) && (
            <nav className={styles.pages} aria-label={t("Stranice prijava")}>
              {page > 1 && (
                <Link href={investorListPath(status, page - 1)} prefetch={false}>
                  {t("Prethodna")}
                </Link>
              )}
              {data.more && (
                <Link href={investorListPath(status, page + 1)} prefetch={false}>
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
      <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="investor-application">
        <ScreenBar
          title={t("Prijava investitora")}
          backHref={investmentPaths.admin}
          backLabel={t("Prijave investitora")}
        />
        {unavailable ? (
          <p className={styles.notice} data-bad="" role="alert">
            {t("Prijave trenutno nisu dostupne. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
          </p>
        ) : (
          <p className={styles.empty}>{t("Ove prijave više nema.")}</p>
        )}
      </main>
    );
  const mail = `mailto:${encodeURIComponent(application.email).replace("%40", "@")}`;
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="investor-application">
      <ScreenBar
        title={t("Prijava investitora")}
        backHref={investorListPath(application.status)}
        backLabel={t("Prijave investitora")}
      />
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
    </main>
  );
}
