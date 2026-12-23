import type { ReactNode } from "react";
import { systemBack } from "../../lib/admin-navigation";
import { faultSeen } from "../../lib/admin-system";
import {
  failingSince,
  faultTitle,
  type SystemProblem,
  systemMoment,
  type Watched,
  type WatchedState,
  watched,
} from "../../lib/system-watch";
import type { SystemStatus as Status } from "../../server/system-watch";
import { PanelGroup, PanelItem, PanelLight, panel } from "../ui/Panel";
import { AdminScreen } from "./AdminScreen";
import styles from "./admin-system.module.css";

/** Whether everything works; what does not stands first, in red, with its reason. */
export function SystemNow({
  problems,
  children,
}: {
  problems: readonly SystemProblem[];
  children: ReactNode;
}) {
  const broken = problems.length > 0;
  return (
    <section className={styles.now}>
      <h2 data-broken={broken || undefined}>
        {broken ? `Ne radi: ${problems.length}` : "Sve radi"}
      </h2>
      {broken && (
        <ul>
          {problems.map(({ key, title, detail }) => (
            <li key={key}>
              <strong>{title}</strong>
              <span>{detail}</span>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.words}>{children}</p>
    </section>
  );
}

/** One job: when it last succeeded and, if it has failed since, why. */
function Job({
  name,
  state,
  off,
  now,
}: {
  name: Watched;
  state?: WatchedState;
  off: boolean;
  now: number;
}) {
  const last = off
    ? "Isključeno u postavkama servera"
    : state?.okAt
      ? `Zadnji put uspjelo ${systemMoment(state.okAt)}`
      : "Još nijednom od pokretanja servera";
  return (
    <PanelItem
      title={<span className={styles.whole}>{watched[name].label}</span>}
      sub={<span className={styles.whole}>{state?.cause ? `${last} · ${state.cause}` : last}</span>}
      end={
        off ? (
          "Isključeno"
        ) : state && failingSince(name, state, now) !== null ? (
          <PanelLight tone="danger">Ne radi</PanelLight>
        ) : state?.failures ? (
          <PanelLight tone="warn">Nije uspjelo</PanelLight>
        ) : state?.okAt ? (
          <PanelLight>Radi</PanelLight>
        ) : (
          "Čeka"
        )
      }
    />
  );
}

/**
 * "Stanje sistema" (0132): the problems of this moment, every job with its last success, and the
 * faults of the last 30 days. The rules are in src/lib/system-watch.ts.
 */
export function SystemStatus({ status, now }: { status: Status | null; now: number }) {
  return (
    <AdminScreen title="Stanje sistema" back={systemBack} design="system-status">
      {!status ? (
        <p className={panel.error} role="alert">
          Stanje se trenutno ne može pročitati. Osvježi stranicu za minutu.
        </p>
      ) : (
        <>
          <SystemNow problems={status.problems}>Server se provjerava svake minute.</SystemNow>
          <div className={panel.halves}>
            <div id="poslovi">
              <PanelGroup title="Poslovi u pozadini">
                {(Object.keys(watched) as Watched[]).map((name) => (
                  <Job
                    key={name}
                    name={name}
                    state={status.watched[name]}
                    off={status.off.includes(name)}
                    now={now}
                  />
                ))}
              </PanelGroup>
            </div>
            <div id="greske">
              <PanelGroup title="Greške u zadnjih 30 dana">
                {status.faults.map((fault) => (
                  <PanelItem
                    key={`${fault.source} ${fault.place} ${fault.cause}`}
                    title={<span className={styles.whole}>{faultTitle(fault)}</span>}
                    sub={
                      <>
                        <span className={styles.whole}>
                          {fault.cause}
                          {fault.version && ` · ${fault.version}`}
                        </span>
                        <span className={styles.whole}>
                          {faultSeen(fault)}
                          {fault.firstAt !== fault.lastAt &&
                            `, prvi put ${systemMoment(fault.firstAt)}`}
                        </span>
                      </>
                    }
                  />
                ))}
                {status.faults.length === 0 && (
                  <p className={panel.empty}>Nema zapisanih grešaka.</p>
                )}
              </PanelGroup>
              {/* The server reads at most a hundred of them (readFaults). */}
              {status.faults.length === 100 && (
                <p className={panel.note}>Ovdje je zadnjih 100 grešaka.</p>
              )}
            </div>
          </div>
        </>
      )}
    </AdminScreen>
  );
}
