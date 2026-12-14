"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  type BlockedPeople as BlockedList,
  type BlockState,
  blockRequestMessage,
  blocksRequest,
} from "../../lib/account-blocks";
import { accountDate } from "../../lib/display-date";
import { personTone } from "../connections/PeopleSearch";
import { useT } from "../i18n/LocaleProvider";
import { profileInitials } from "../people/PersonalProfileCard";
import { rowStyles } from "../ui/Rows";
import { Switch } from "../ui/Switch";
import styles from "./blocks.module.css";

/**
 * Blokirani korisnici: a row per person (initials on the person's soft colour, the name, the day
 * of the block and "Odblokiraj" with its confirmation), what a block does, then "Vidljivost u
 * pretrazi" with its switch.
 */
export function BlockedPeople({
  accountId,
  initial,
  note,
}: {
  accountId: string;
  initial: BlockedList;
  note?: string;
}) {
  const t = useT();
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  const router = useRouter();
  useEffect(() => () => running.current?.abort(), []);

  async function update(page: number, operation?: (signal: AbortSignal) => Promise<void>) {
    if (running.current && !running.current.signal.aborted) return;
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (operation) await operation(controller.signal);
      let list = await blocksRequest<BlockedList>(accountId, `?page=${page}`, {
        signal: controller.signal,
      });
      if (!list.items.length && page > 1)
        list = await blocksRequest<BlockedList>(accountId, `?page=${page - 1}`, {
          signal: controller.signal,
        });
      setData(list);
      setConfirm(null);
      if (operation) {
        setMessage(t("Postavka je sačuvana."));
        router.refresh();
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(t(blockRequestMessage(failure)));
        setConfirm(null);
      }
    } finally {
      if (running.current === controller) {
        running.current = null;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }

  const filter = (
    <section className={rowStyles.group} aria-labelledby="blokirani-vidljivost">
      <h2 id="blokirani-vidljivost">{t("Vidljivost u pretrazi")}</h2>
      <div className={rowStyles.card}>
        <div className={rowStyles.row} data-two="">
          <span className={rowStyles.text}>
            <span className={rowStyles.title}>
              {t("Sakrij djelatnosti blokiranih korisnika u pretrazi")}
            </span>
            <span className={rowStyles.sub}>
              {t("Važi za pretragu i prijedloge u Reelsima dok koristiš svoj nalog.")}
            </span>
          </span>
          <Switch
            checked={data.hideInSearch}
            disabled={busy}
            label={t("Sakrij djelatnosti blokiranih korisnika u pretrazi")}
            onChange={(hideInSearch) => {
              void update(data.page, async (signal) => {
                await blocksRequest(accountId, "", {
                  method: "PATCH",
                  body: JSON.stringify({ hideInSearch }),
                  signal,
                });
              });
            }}
          />
        </div>
      </div>
    </section>
  );
  // iPhone look (2026-12-14, canvas PostavkeApp): the people in one grouped card, what a block
  // does as the quiet line under it, then the search option as its own group.
  return (
    <div className={styles.workspace} aria-busy={busy}>
      <section className={rowStyles.group} aria-labelledby="blokirani-lista">
        <h2 id="blokirani-lista">{t("Blokirani")}</h2>
        {data.items.length > 0 ? (
          <ul className={`${rowStyles.card} ${styles.list}`}>
            {data.items.map((item) => (
              <li
                key={item.id}
                className={rowStyles.row}
                data-two={item.blockedAt ? "" : undefined}
              >
                <span
                  className={styles.initials}
                  data-tone={personTone(item.id)}
                  aria-hidden="true"
                >
                  {profileInitials(item.name)}
                </span>
                <span className={rowStyles.text}>
                  <span className={rowStyles.title} dir="auto">
                    {item.name}
                  </span>
                  {item.blockedAt && (
                    <span className={rowStyles.sub}>
                      {t("Blokiran")} {accountDate(item.blockedAt)}
                    </span>
                  )}
                </span>
                <div className={styles.actions}>
                  {confirm === item.id ? (
                    <>
                      <button
                        type="button"
                        className={rowStyles.smallButton}
                        disabled={busy}
                        onClick={() => {
                          void update(data.page, async (signal) => {
                            await blocksRequest<BlockState>(
                              accountId,
                              `/${encodeURIComponent(item.id)}`,
                              {
                                method: "PATCH",
                                body: JSON.stringify({
                                  blocked: false,
                                  expectedVersion: item.version,
                                }),
                                signal,
                              },
                            );
                          });
                        }}
                      >
                        {t("Potvrdi odblokiranje")}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className={`${rowStyles.smallButton} ${styles.quiet}`}
                        onClick={() => setConfirm(null)}
                      >
                        {t("Odustani")}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={rowStyles.smallButton}
                      disabled={busy}
                      onClick={() => setConfirm(item.id)}
                      aria-label={`${t("Odblokiraj")} ${item.name}`}
                    >
                      {t("Odblokiraj")}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className={`${rowStyles.card} ${styles.empty}`}>{t("Nemaš blokiranih korisnika.")}</p>
        )}
        {(data.page > 1 || data.hasMore) && (
          <nav className={styles.pagination} aria-label={t("Stranice blokiranih korisnika")}>
            <button
              type="button"
              className={rowStyles.smallButton}
              disabled={busy || data.page === 1}
              onClick={() => void update(data.page - 1)}
            >
              {t("Prethodna")}
            </button>
            <span>{data.page}</span>
            <button
              type="button"
              className={rowStyles.smallButton}
              disabled={busy || !data.hasMore}
              onClick={() => void update(data.page + 1)}
            >
              {t("Sljedeća")}
            </button>
          </nav>
        )}
      </section>
      {note && <p className={rowStyles.footnote}>{note}</p>}
      {filter}
      {message && (
        <p role="status" className={rowStyles.footnote}>
          {message}
        </p>
      )}
      {error && (
        <div className={styles.feedback} role="alert">
          <p>{error}</p>
          <button
            className={rowStyles.smallButton}
            disabled={busy}
            onClick={() => void update(data.page)}
            type="button"
          >
            {t("Učitaj trenutno stanje")}
          </button>
        </div>
      )}
    </div>
  );
}
