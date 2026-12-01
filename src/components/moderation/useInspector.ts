"use client";

import { useEffect, useState } from "react";
import { createInspectionApi } from "../../lib/moderation";

const api = createInspectionApi();

/**
 * Whether the signed-in account is an inspector, for the "Inspekcija" row of the account's
 * menu and overview. It asks the inspector's own list each time (an account that is not one is
 * refused there) and keeps nothing, so a removed mark hides the row on the next read.
 */
export function useInspector(accountId: string | null | undefined, enabled = true): boolean {
  const [inspector, setInspector] = useState(false);
  useEffect(() => {
    setInspector(false);
    if (!accountId || !enabled) return;
    const controller = new AbortController();
    api
      .tasks(controller.signal)
      .then((tasks) => {
        if (!controller.signal.aborted) setInspector(tasks.accountId === accountId);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [accountId, enabled]);
  return inspector;
}
