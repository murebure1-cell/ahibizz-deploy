import { adminSectionPath } from "../../lib/admin-navigation";
import {
  failingSince,
  systemMoment,
  type Watched,
  type WatchedState,
  watched,
} from "../../lib/system-watch";
import type { SystemStatus as Status } from "../../server/system-watch";
import { Row, RowGroup, RowPill, rowStyles, ScreenBar } from "../ui/Rows";
import table from "./admin-table.module.css";

const sources = { server: "Server", job: "Posao", web: "Preglednik", app: "Aplikacija" } as const;
/** "3 puta", "21 put". */
const times = (count: number) =>
  `${count} ${count % 10 === 1 && count % 100 !== 11 ? "put" : "puta"}`;

/** One job: when it last succeeded and, if it has failed since, why. */
function JobRow({ name, state, now }: { name: Watched; state?: WatchedState; now: number }) {
  const down = state && failingSince(name, state, now) !== null;
  const last = state?.okAt
    ? `Zadnji put uspjelo ${systemMoment(state.okAt)}`
    : "Još nijednom od pokretanja servera";
  return (
    <Row
      title={watched[name].label}
      sub={state?.cause ? `${last} · ${state.cause}` : last}
      tone={down ? "danger" : undefined}
      end={
        down ? (
          <RowPill kind="off">Ne radi</RowPill>
        ) : state?.failures ? (
          <RowPill kind="wait">Nije uspjelo</RowPill>
        ) : state?.okAt ? (
          <RowPill kind="ok">Radi</RowPill>
        ) : (
          <RowPill kind="off">Čeka</RowPill>
        )
      }
    />
  );
}

/**
 * What works and what does not (0132): the problems of this moment, the faults of the last 30
 * days, and every job with its last success. For the administration only, Bosnian like the rest
 * of it; the rules are in src/lib/system-watch.ts.
 */
export function SystemStatus({ status, now }: { status: Status | null; now: number }) {
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="system-status">
      <ScreenBar title="Stanje sistema" backHref={adminSectionPath("system")} backLabel="Alati" />
      {!status ? (
        <p className={rowStyles.lead} role="alert">
          Stanje se trenutno ne može pročitati. Osvježi stranicu za minutu.
        </p>
      ) : (
        <>
          <RowGroup title="Sada">
            {status.problems.length ? (
              status.problems.map(({ key, title, detail }) => (
                <Row key={key} icon="info" tone="danger" title={title} sub={detail} />
              ))
            ) : (
              <Row icon="check" title="Sve radi" sub="Server se provjerava svake minute" />
            )}
          </RowGroup>
          <section className={rowStyles.group} aria-label="Greške u zadnjih 30 dana">
            <h2>Greške u zadnjih 30 dana</h2>
            <ul className={table.box}>
              {status.faults.length ? (
                <>
                  <li className={`${table.tr} ${table.th}`} aria-hidden="true">
                    <span className={table.c}>Šta i gdje</span>
                    <span className={table.fix}>Koliko</span>
                    <span className={table.fix}>Zadnji put</span>
                  </li>
                  {status.faults.map((fault) => (
                    <li key={`${fault.source} ${fault.place} ${fault.cause}`} className={table.tr}>
                      <span className={table.c}>
                        <b>{fault.cause}</b>
                        <small>
                          {sources[fault.source]} ·{" "}
                          {watched[fault.place as Watched]?.label ?? fault.place}
                          {fault.version ? ` · ${fault.version}` : ""} · prvi put{" "}
                          {systemMoment(fault.firstAt)}
                        </small>
                      </span>
                      <span className={table.fix}>{times(fault.seen)}</span>
                      <span className={table.fix}>{systemMoment(fault.lastAt)}</span>
                    </li>
                  ))}
                </>
              ) : (
                <li className={table.empty}>Nema zapisanih grešaka.</li>
              )}
            </ul>
          </section>
          <RowGroup title="Poslovi u pozadini">
            {(Object.keys(watched) as Watched[]).map((name) => (
              <JobRow key={name} name={name} state={status.watched[name]} now={now} />
            ))}
          </RowGroup>
        </>
      )}
    </main>
  );
}
