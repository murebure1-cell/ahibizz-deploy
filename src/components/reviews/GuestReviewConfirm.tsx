"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createReviewsApi, type ReviewsApi, ReviewsClientError } from "../../lib/reviews";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "../ui/flow-screen.module.css";
import { SuccessMark } from "../ui/SuccessMark";

type State =
  | { step: "reading" }
  | { step: "ready"; token: string }
  | { step: "busy"; token: string }
  | { step: "published"; businessId: string }
  | { step: "expired" }
  | { step: "failed"; token: string };

/**
 * The guest's review published from the link in the e-mail, as the fifth version draws the last
 * step of writing a review (prototype v5, Potvrdi recenziju and Recenzija je objavljena): a close
 * at the top, the large title, what the tap does, and the action in a foot that stays at the
 * bottom. The page knows only the link, not the review, so it shows no summary of it.
 *
 * Reads `#k=` once, removes it from the address bar and publishes on one tap.
 */
export function GuestReviewConfirm({ api: provided }: { api?: ReviewsApi }) {
  const t = useT();
  const api = useMemo(() => provided ?? createReviewsApi(), [provided]);
  const [state, setState] = useState<State>({ step: "reading" });
  // Read once per mounted page: the address bar is cleared right after, and a second run of the
  // effect (React's development check) must not find it empty and call the link expired.
  const read = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (read.current === undefined) {
      read.current = /^#k=([A-Za-z0-9_-]{43})$/.exec(window.location.hash)?.[1] ?? null;
      // The token leaves the address bar, so it is not kept in history or shared by copying.
      if (window.location.hash)
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    const token = read.current;
    setState(token ? { step: "ready", token } : { step: "expired" });
  }, []);
  async function publish() {
    if (state.step !== "ready" && state.step !== "failed") return;
    const { token } = state;
    setState({ step: "busy", token });
    try {
      const { businessId } = await api.confirm(token);
      setState({ step: "published", businessId });
    } catch (error) {
      setState(
        error instanceof ReviewsClientError && (error.status === 410 || error.status === 400)
          ? { step: "expired" }
          : { step: "failed", token },
      );
    }
  }
  const published = state.step === "published";
  return (
    <main
      id="glavni-sadrzaj"
      className={styles.screen}
      data-design="guest-review-confirm"
      data-hides-tab-bar=""
    >
      <div className={styles.top}>
        <Link href="/" className="ui-round" aria-label={t("Zatvori")} prefetch={false}>
          <Icon name="close" />
        </Link>
      </div>
      <h1 className={published ? styles.hidden : styles.title}>{t("Potvrdi recenziju")}</h1>
      {published ? (
        <SuccessMark
          title={t("Recenzija je objavljena.")}
          focusTitle
          status
          className={styles.done}
        >
          {/* The link names no business, so neither does the thanks. */}
          {t("Hvala. Tvoja recenzija je sada na profilu djelatnosti.")}
        </SuccessMark>
      ) : state.step === "expired" ? (
        <p className={styles.lead} role="alert">
          {t(
            "Link je istekao ili je već iskorišten. Ako je recenzija objavljena, vidi je na stranici djelatnosti.",
          )}
        </p>
      ) : state.step === "reading" ? null : (
        <>
          <p className={styles.lead}>{t("Recenzija se objavljuje kad dodirneš dugme.")}</p>
          <p className={styles.note}>
            <Icon name="user" aria-hidden="true" />
            <span>{t("Recenzija se objavljuje s tvojim imenom.")}</span>
          </p>
          {state.step === "failed" && (
            <p role="alert" className={styles.error}>
              {t("Recenzije trenutno nisu dostupne. Pokušaj ponovo.")}
            </p>
          )}
        </>
      )}
      <div className={styles.foot}>
        {published ? (
          <>
            <Link
              href={`/djelatnosti/${state.businessId}#recenzije`}
              className={`button ${styles.grow}`}
              prefetch={false}
            >
              {t("Pogledaj djelatnost")}
            </Link>
            <Link href="/" className={`button button-ink ${styles.grow}`} prefetch={false}>
              {t("Gotovo")}
            </Link>
          </>
        ) : state.step === "expired" ? (
          <Link href="/" className={`button button-ink ${styles.end}`} prefetch={false}>
            {t("Gotovo")}
          </Link>
        ) : state.step === "reading" ? null : (
          <button
            type="button"
            className={`button button-primary ${styles.end}`}
            disabled={state.step === "busy"}
            onClick={() => void publish()}
          >
            {state.step === "busy" ? t("Objavljujem…") : t("Objavi recenziju")}
          </button>
        )}
      </div>
    </main>
  );
}
