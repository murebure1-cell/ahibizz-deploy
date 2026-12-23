import Link from "next/link";
import { plainDate } from "../../lib/admin-overview";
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
} from "../../lib/investment";
import { PanelFact, PanelGroup, PanelItem, PanelList, panel } from "../ui/Panel";
import { AdminScreen } from "./AdminScreen";
import styles from "./content-admin.module.css";
import { InvestorSearch, type InvestorSearchAction } from "./InvestorSearch";

type Action = (form: FormData) => Promise<void>;

/** What the pages say after an action, by the word in the address. */
export const investorNotices = {
  sacuvano: { text: "Sačuvano.", bad: false },
  obrisano: { text: "Prijava je obrisana.", bad: false },
  potvrdi: { text: "Za brisanje označi potvrdu.", bad: true },
  provjeri: { text: "Izmjena nije sačuvana. Provjeri prijavu i pokušaj ponovo.", bad: true },
} as const;
export type InvestorNotice = keyof typeof investorNotices;
export function investorNotice(value: unknown): InvestorNotice | null {
  return typeof value === "string" && Object.hasOwn(investorNotices, value)
    ? (value as InvestorNotice)
    : null;
}

function Notice({ notice }: { notice: InvestorNotice | null }) {
  if (!notice) return null;
  const { text, bad } = investorNotices[notice];
  return (
    <p className={bad ? panel.error : panel.done} role={bad ? "alert" : "status"}>
      {text}
    </p>
  );
}

const statusTones: Partial<Record<InvestorStatus, string>> = { new: "warn", accepted: "accent" };

const unavailable =
  "Prijave trenutno nisu dostupne. Osvježi stranicu ili pokušaj za nekoliko minuta.";

/**
 * The administration's list of investors' applications (AHI Investment, first phase): a search
 * by the e-mail address of an application, one state at a time with the oldest first, and the
 * way to each. A row names the person and the address, so one is found without opening every
 * application.
 */
export function InvestorApplicationList({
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
  return (
    <AdminScreen design="investor-applications">
      {!data ? (
        <p className={panel.error} role="alert">
          {unavailable}
        </p>
      ) : (
        <>
          <Notice notice={notice} />
          <InvestorSearch find={find} operatorId={data.operatorId} />
          <nav className={panel.chips} aria-label="Stanje prijave">
            {investorStatuses.map((item) => (
              <Link
                key={item.id}
                href={investorListPath(item.id)}
                aria-current={item.id === status ? "page" : undefined}
                prefetch={false}
              >
                {item.label}
                <span>{data.counts[item.id]}</span>
              </Link>
            ))}
          </nav>
          <PanelList>
            {data.applications.map((item) => (
              <PanelItem
                key={item.id}
                title={<bdi>{item.name}</bdi>}
                sub={
                  <>
                    <bdi>{item.town}</bdi> · {investmentAmountLabel(item.amount)} ·{" "}
                    <bdi>{item.email}</bdi>
                  </>
                }
                end={plainDate(item.createdAt)}
                href={investorDetailPath(item.id)}
              />
            ))}
            {data.applications.length === 0 && (
              <p className={panel.empty}>Nema prijava u ovom stanju.</p>
            )}
          </PanelList>
          {(page > 1 || data.more) && (
            <nav className={panel.pager} aria-label="Stranice prijava">
              <span>Strana {page}</span>
              <span>
                {page > 1 && (
                  <Link
                    href={investorListPath(status, page - 1)}
                    prefetch={false}
                    className={panel.quiet}
                  >
                    Prethodna
                  </Link>
                )}
                {data.more && (
                  <Link
                    href={investorListPath(status, page + 1)}
                    prefetch={false}
                    className={panel.quiet}
                  >
                    Sljedeća
                  </Link>
                )}
              </span>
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
export function InvestorApplicationDetail({
  application,
  unavailable: unread = false,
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
  if (!application || unread)
    return (
      <AdminScreen
        title="Prijava investitora"
        back={{ href: investmentPaths.admin, label: "Investitori" }}
        design="investor-application"
      >
        {unread ? (
          <p className={panel.error} role="alert">
            {unavailable}
          </p>
        ) : (
          <PanelList>
            <p className={panel.empty}>Ove prijave više nema.</p>
          </PanelList>
        )}
      </AdminScreen>
    );
  const mail = `mailto:${encodeURIComponent(application.email).replace("%40", "@")}`;
  return (
    <AdminScreen
      title={application.name}
      back={{ href: investorListPath(application.status), label: "Investitori" }}
      design="investor-application"
      tools={
        <a className={panel.quiet} href={mail}>
          Piši emailom
        </a>
      }
    >
      <Notice notice={notice} />
      <div className={panel.halves}>
        <div>
          <PanelGroup title="Podaci iz prijave">
            <PanelFact label="Stanje prijave">
              <span className={panel.tone} data-tone={statusTones[application.status]}>
                {investorStatusLabel(application.status)}
              </span>
            </PanelFact>
            <PanelFact label="Email">
              <bdi>{application.email}</bdi>
            </PanelFact>
            <PanelFact label="Telefon">
              <bdi>{application.phone}</bdi>
            </PanelFact>
            <PanelFact label="Grad">
              <bdi>{application.town}</bdi>
            </PanelFact>
            <PanelFact label="Okvirni iznos">{investmentAmountLabel(application.amount)}</PanelFact>
            <PanelFact label="Modeli">
              {application.models.map(investmentModelName).join(", ")}
            </PanelFact>
            <PanelFact label="Poslano">{plainDate(application.createdAt)}</PanelFact>
            <PanelFact label="Saglasnost za kontakt">{plainDate(application.consentAt)}</PanelFact>
            {application.updatedAt && (
              <PanelFact label="Zadnja izmjena">
                {plainDate(application.updatedAt)}
                {application.updatedBy && (
                  <>
                    {" · "}
                    <bdi>{application.updatedBy}</bdi>
                  </>
                )}
              </PanelFact>
            )}
          </PanelGroup>
        </div>
        <div>
          <form action={save} className={panel.card}>
            <h2 className={panel.cardTitle}>Stanje i bilješka</h2>
            <input type="hidden" name="operator" value={operatorId} />
            <input type="hidden" name="id" value={application.id} />
            <label className={panel.field}>
              <span>Stanje prijave</span>
              <select className={panel.input} name="status" defaultValue={application.status}>
                {investorStatuses.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={panel.field}>
              <span>Bilješka, vidi je samo administracija</span>
              <textarea
                className={panel.input}
                name="note"
                rows={4}
                maxLength={investorLimits.note}
                defaultValue={application.note}
              />
            </label>
            <div className={styles.actions}>
              <button className={panel.main} type="submit">
                Sačuvaj
              </button>
            </div>
          </form>
          <form action={remove} className={panel.card}>
            <h2 className={panel.cardTitle}>Obriši prijavu</h2>
            <p className={styles.hint}>
              Brisanje je trajno: prijava i bilješka nestaju i ne mogu se vratiti. Radi se na
              zahtjev osobe koja je prijavu poslala.
            </p>
            <input type="hidden" name="operator" value={operatorId} />
            <input type="hidden" name="id" value={application.id} />
            <label className={styles.check}>
              <input type="checkbox" name="confirm" required />
              Potvrđujem trajno brisanje ove prijave.
            </label>
            <div className={styles.actions}>
              <button className={panel.danger} type="submit">
                Trajno obriši prijavu
              </button>
            </div>
          </form>
        </div>
      </div>
    </AdminScreen>
  );
}
