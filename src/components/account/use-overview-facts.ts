"use client";

import { useEffect, useState } from "react";
import { type AccountOverviewFacts, readOverview } from "../../lib/account-overview";

/**
 * The account overview for a screen that shows a part of it (Danas, Moje djelatnosti):
 * `undefined` while it is read, `null` when it cannot be, the facts otherwise. Read again when
 * `refresh` changes.
 */
export function useOverviewFacts(
  accountId: string | undefined,
  active: boolean,
  refresh = 0,
): AccountOverviewFacts | null | undefined {
  const [facts, setFacts] = useState<AccountOverviewFacts | null | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh repeats the read on purpose.
  useEffect(() => {
    if (!active || !accountId) return;
    const controller = new AbortController();
    fetch("/api/account/overview", {
      cache: "no-store",
      credentials: "same-origin",
      mode: "same-origin",
      redirect: "error",
      headers: { "X-AhiBizz-Account-ID": accountId },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("unavailable");
        setFacts(readOverview(await response.json(), accountId));
      })
      .catch(() => {
        if (!controller.signal.aborted) setFacts(null);
      });
    return () => controller.abort();
  }, [active, accountId, refresh]);
  return facts;
}
