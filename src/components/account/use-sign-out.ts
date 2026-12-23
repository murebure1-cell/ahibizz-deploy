"use client";

import { useState } from "react";
import { forgetRememberedArea } from "../../lib/location-area-storage";
import { clearBrowserMessagingRecovery } from "../../lib/messaging-recovery-storage";
import { useAppAppearance } from "../appearance/AppAppearance";

/** Signing out from anywhere in the app: what this browser kept for the account goes with it. */
export function useSignOut(accountId: string | undefined) {
  const { resetAppearance } = useAppAppearance();
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signOut(): Promise<boolean> {
    if (leaving || !accountId) return false;
    setLeaving(true);
    setFailed(false);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok || (await response.json()).ok !== true) throw new Error("sign-out");
      clearBrowserMessagingRecovery(accountId);
      forgetRememberedArea();
      resetAppearance();
      window.location.assign("/prijava");
      return true;
    } catch {
      setFailed(true);
      setLeaving(false);
      return false;
    }
  }
  return { leaving, failed, signOut };
}
