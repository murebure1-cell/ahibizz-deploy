"use client";

import { useEffect, useState } from "react";
import type { BusinessDetails } from "../../lib/business-details";
import { openPillState } from "../../lib/home-cards";
import { useT } from "../i18n/LocaleProvider";
import styles from "./home-cards.module.css";

/**
 * "Otvoreno do 22:00", "Otvara u 9:00" or "Zatvoreno" on a home card, on the business's own
 * clock. Nothing when the business gave no hours, and nothing before the page knows the moment
 * (so the server and the first paint agree). `tone="photo"` is the pill over a dark photo.
 */
export function HomeOpenPill({
  details,
  checkedAt,
  tone = "surface",
}: {
  details?: BusinessDetails | null;
  checkedAt?: string;
  tone?: "surface" | "photo";
}) {
  const t = useT();
  const [now, setNow] = useState<Date | null>(() => (checkedAt ? new Date(checkedAt) : null));
  useEffect(() => {
    if (!details?.hours) return;
    const update = () => setNow(new Date());
    update();
    const interval = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [details]);
  const state = now ? openPillState(details, now) : null;
  if (!state) return null;
  return (
    <span
      className={styles.openPill}
      data-open={state.open}
      data-tone={tone}
      title={details?.timezone ?? undefined}
    >
      {"time" in state ? t(state.text, { time: state.time }) : t(state.text)}
    </span>
  );
}
