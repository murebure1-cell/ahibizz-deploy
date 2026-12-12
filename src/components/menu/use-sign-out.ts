"use client";

import { useState } from "react";
import { forgetRememberedArea } from "../../lib/location-area-storage";
import { clearBrowserMessagingRecovery } from "../../lib/messaging-recovery-storage";
import { useAppAppearance } from "../appearance/AppAppearance";
import { useI18n } from "../i18n/LocaleProvider";

/**
 * Sign-out from a menu: the session ends on the server, nothing of the account stays in this
 * browser's memory, and the sign-in page opens. A failure keeps the screen and says so.
 */
export function useSignOut(accountId: string | null) {
  const { t } = useI18n();
  const { resetAppearance } = useAppAppearance();
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    if (leaving || !accountId) return;
    setLeaving(true);
    setError("");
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
    } catch {
      setError(t("Odjava nije uspjela. Pokušaj ponovo."));
      setLeaving(false);
    }
  }
  return { leaving, error, signOut };
}
