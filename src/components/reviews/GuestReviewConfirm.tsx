"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { homePath } from "../../lib/front-page";
import { createReviewsApi, type ReviewsApi, ReviewsClientError } from "../../lib/reviews";
import { useT } from "../i18n/LocaleProvider";
import { rowStyles, ScreenBar } from "../ui/Rows";
import { SuccessMark } from "../ui/SuccessMark";
import styles from "./business-reviews.module.css";

type State =
  | { step: "reading" }
  | { step: "ready"; token: string }
  | { step: "busy"; token: string }
  | { step: "published"; businessId: string }
  | { step: "expired" }
  | { step: "exists" }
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
          : error instanceof ReviewsClientError && error.code === "REVIEW_EXISTS"
            ? { step: "exists" }
            : { step: "failed", token },
      );
    }
  }
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="guest-review-confirm">
      {/* Opened from a link in an e-mail, so the way back is the home page. */}
      <ScreenBar title={t("Potvrdi recenziju")} backHref={homePath} backLabel={t("Početna")} />
      {state.step === "published" ? (
        <>
          <SuccessMark
            compact
            status
            className={rowStyles.infoCard}
            title={t("Recenzija je objavljena.")}
          />
          <div className={rowStyles.actions}>
            <Link
              href={`/djelatnosti/${state.businessId}#recenzije`}
              className="button button-primary"
            >
              {t("Pogledaj djelatnost")}
            </Link>
          </div>
        </>
      ) : state.step === "expired" ? (
        <p className={rowStyles.infoCard} role="alert">
          {t(
            "Link je istekao ili je već iskorišten. Ako je recenzija objavljena, vidi je na stranici djelatnosti.",
          )}
        </p>
      ) : state.step === "exists" ? (
        <p className={rowStyles.infoCard} role="alert">
          {t(
            "Sa svog naloga već imaš recenziju ove djelatnosti, pa ova nije objavljena. Broji se jedna recenzija po osobi.",
          )}
        </p>
      ) : state.step === "reading" ? null : (
        <>
          <p className={rowStyles.lead}>{t("Recenzija se objavljuje kad dodirneš dugme.")}</p>
          {state.step === "failed" && (
            <p role="alert" className={`${rowStyles.footnote} ${styles.error}`}>
              {t("Recenzije trenutno nisu dostupne. Pokušaj ponovo.")}
            </p>
          )}
          <div className={rowStyles.actions}>
            <button
              type="button"
              className="button button-primary"
              disabled={state.step === "busy"}
              onClick={() => void publish()}
            >
              {t("Objavi recenziju")}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
