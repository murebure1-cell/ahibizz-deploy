"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createReviewsApi, type ReviewsApi, ReviewsClientError } from "../../lib/reviews";
import { useT } from "../i18n/LocaleProvider";
import support from "../support/resources.module.css";
import styles from "./business-reviews.module.css";

type State =
  | { step: "reading" }
  | { step: "ready"; token: string }
  | { step: "busy"; token: string }
  | { step: "published"; businessId: string }
  | { step: "expired" }
  | { step: "failed"; token: string };

/** Reads `#k=` once, removes it from the address bar and publishes on one tap. */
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
  return (
    <main id="glavni-sadrzaj" className={support.page} data-design="guest-review-confirm">
      <h1>{t("Potvrdi recenziju")}</h1>
      {state.step === "published" ? (
        <>
          <p className={support.confirmed} role="status">
            {t("Recenzija je objavljena.")}
          </p>
          <Link href={`/djelatnosti/${state.businessId}#recenzije`} className={styles.signin}>
            {t("Pogledaj djelatnost")}
          </Link>
        </>
      ) : state.step === "expired" ? (
        <p role="alert">
          {t(
            "Link je istekao ili je već iskorišten. Ako je recenzija objavljena, vidi je na stranici djelatnosti.",
          )}
        </p>
      ) : state.step === "reading" ? null : (
        <>
          <p>{t("Recenzija se objavljuje kad dodirneš dugme.")}</p>
          {state.step === "failed" && (
            <p role="alert" className={styles.error}>
              {t("Recenzije trenutno nisu dostupne. Pokušaj ponovo.")}
            </p>
          )}
          <button
            type="button"
            className={styles.primary}
            disabled={state.step === "busy"}
            onClick={() => void publish()}
          >
            {t("Objavi recenziju")}
          </button>
        </>
      )}
    </main>
  );
}
