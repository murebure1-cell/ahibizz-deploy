import { headers } from "next/headers";
import Link from "next/link";
import { AdminCrumb, AdminHead, AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { CaseWords, caseStyles as styles } from "../../../../components/admin/CaseCard";
import { caseIcons } from "../../../../components/admin/case-icons";
import { CountAgain, OpenedReport } from "../../../../components/admin/OpenedReport";
import { RequestCase } from "../../../../components/admin/RequestCase";
import { Ph, panel } from "../../../../components/ui/Panel";
import { reportPath, reportsPath } from "../../../../lib/admin-navigation";
import { waitingSince } from "../../../../lib/display-date";
import { readReports } from "../../../../server/admin/reports";
import { administrator, sendAway } from "../../../../server/administrator";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Prijave i pravila" };

/** What the last step did, or why it did not (`status` of components/admin/report-actions.ts). */
const done: Record<string, string> = {
  odgovoreno: "Odgovor je poslan.",
  rijeseno: "Označeno kao riješeno.",
  spremljeno: "Spremljeno.",
  sakriveno: "Sakriveno. Prijavu još označi kao riješenu.",
  uklonjeno: "Komentar je uklonjen. Prijavu još označi kao riješenu.",
  obrisan: "Zahtjev za brisanje je obrađen.",
};
const problems: Record<string, string> = {
  provjeri: "Nije uspjelo. Provjeri slučaj prije ponovnog pokušaja.",
  potvrda: "Email za potvrdu mora odgovarati nalogu iz zahtjeva.",
  zasticen: "Brisanje administratorskog naloga treba obraditi kroz podršku.",
  termini: "Nalog ima buduće aktivne termine. Prvo dogovori njihovu obradu s učesnicima.",
  djelatnosti: "Prvo prenesi ili ukloni djelatnosti koje su još vezane za ovaj nalog.",
  zahtjev: "Zahtjev više nije otvoren. Provjeri red zahtjeva.",
  naplata: "Nalog ima uključenu naplatu. Prvo otkaži pretplatu u Dodo panelu.",
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const word = (list: Record<string, string>, id: unknown) =>
  typeof id === "string" && Object.hasOwn(list, id) ? list[id] : null;

/**
 * "Prijave i pravila · Čeka": questions, reports, requests, reported reviews and inspectors'
 * findings in one queue, newest first, and the chosen one beside it with what can be done.
 */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const { zahtjev, strana, status } = await searchParams;
  const asked = typeof zahtjev === "string" && uuid.test(zahtjev) ? zahtjev.toLowerCase() : null;
  if (!(await administrator(asked ? reportPath(asked) : reportsPath))) return <AdminUnavailable />;
  const page = typeof strana === "string" && /^[1-9]\d{0,3}$/.test(strana) ? Number(strana) : 1;
  let data: Awaited<ReturnType<typeof readReports>> = null;
  try {
    data = await readReports(await headers(), page - 1, asked);
  } catch (error) {
    sendAway(error, reportsPath);
  }
  const said = word(done, status);
  const problem = word(problems, status);
  const now = new Date();
  const turn = (to: number) => (to > 1 ? `${reportsPath}?strana=${to}` : reportsPath);
  return (
    <main id="glavni-sadrzaj" className={panel.page} data-design="reports">
      <div className={styles.top} data-opened={asked ? "" : undefined}>
        <AdminHead />
      </div>
      {asked && (
        <div className={panel.narrow}>
          <AdminCrumb href={reportsPath} label="Prijave i pravila" />
        </div>
      )}
      {said && (
        <p className={panel.done} role="status">
          {said}
        </p>
      )}
      {problem && (
        <p className={panel.error} role="alert">
          {problem}
        </p>
      )}
      {!data ? (
        <p className={panel.error} role="alert">
          Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.
        </p>
      ) : (
        <div className={styles.split}>
          <CountAgain waiting={data.rows.map((row) => row.id).join()} />
          <section
            className={asked ? `${styles.queue} ${panel.wide}` : styles.queue}
            aria-label="Čeka"
          >
            <div className={styles.rows}>
              {data.rows.map((row) => (
                <Link
                  key={row.id}
                  className={styles.row}
                  href={page > 1 ? `${reportPath(row.id)}&strana=${page}` : reportPath(row.id)}
                  prefetch={false}
                  aria-current={row.id === data.id ? "true" : undefined}
                >
                  <span>
                    <Ph icon={caseIcons[row.kind]} />
                  </span>
                  <span>
                    <strong dir="auto">{row.title}</strong>
                    <small dir="auto">{row.sub}</small>
                  </span>
                  <time dateTime={row.at.toISOString()}>{waitingSince(row.at, now)}</time>
                </Link>
              ))}
              {!data.rows.length && <p className={panel.empty}>Ništa ne čeka.</p>}
            </div>
            {(page > 1 || data.more) && (
              <nav className={panel.pager} aria-label="Stranice">
                <span />
                <span>
                  {page > 1 && (
                    <Link className={panel.quiet} href={turn(page - 1)} prefetch={false}>
                      Prethodna
                    </Link>
                  )}
                  {data.more && (
                    <Link className={panel.quiet} href={turn(page + 1)} prefetch={false}>
                      Sljedeća
                    </Link>
                  )}
                </span>
              </nav>
            )}
          </section>
          {data.id && (
            <section
              className={asked ? styles.case : `${styles.case} ${panel.wide}`}
              aria-label="Otvoreni slučaj"
            >
              {!data.opened ? (
                <div className={panel.card}>
                  <CaseWords title="Ovo je već riješeno">Izaberi sljedeće što čeka.</CaseWords>
                </div>
              ) : data.opened.kind === "request" ? (
                <RequestCase item={data.opened.item} operatorId={data.operatorId} />
              ) : (
                <OpenedReport key={data.id} report={data.opened} operatorId={data.operatorId} />
              )}
            </section>
          )}
        </div>
      )}
    </main>
  );
}
