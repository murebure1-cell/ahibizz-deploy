"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { deviceNotificationSettingsPath } from "../../lib/activity";
import { useT } from "../i18n/LocaleProvider";

/**
 * On a device that has not allowed notifications yet, "Obavijesti" offers to turn them on
 * (2026-12-18). Only the person can allow them; mail and the bell reach her either way.
 */
export function PushPrompt({ className }: { className?: string }) {
  const t = useT();
  const [state, setState] = useState<NotificationPermission | null>(null);
  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator)
      setState(Notification.permission);
  }, []);
  if (state === null || state === "granted") return null;
  return (
    <p className={className} role="note">
      {state === "denied" ? (
        t("Obavještenja su blokirana u ovom pregledniku. Uključi ih u postavkama preglednika.")
      ) : (
        <>
          {t("Ovaj uređaj još ne prima obavještenja.")}{" "}
          <Link href={deviceNotificationSettingsPath} prefetch={false}>
            {t("Uključi obavještenja")}
          </Link>
        </>
      )}
    </p>
  );
}
