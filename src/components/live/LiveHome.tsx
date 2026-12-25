import { Suspense } from "react";
import type { LiveTotals } from "../../lib/live-totals";
import { LiveCard } from "./LiveCard";
import styles from "./live.module.css";

/** The place of "AhiBizz uživo" on Početna; it stands empty in its own size while the numbers are counted. */
export function LiveHome({ totals }: { totals: Promise<LiveTotals | null> }) {
  return (
    <Suspense fallback={<div className={`${styles.card} ${styles.home}`} aria-hidden="true" />}>
      <Counted totals={totals} />
    </Suspense>
  );
}

async function Counted({ totals }: { totals: Promise<LiveTotals | null> }) {
  const first = await totals;
  return first && <LiveCard first={first} />;
}
