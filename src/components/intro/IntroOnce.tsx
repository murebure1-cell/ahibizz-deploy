"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { isAhiBizzAndroidLaunch } from "../../lib/android-association";

/** Set when the intro has been shown on this device, so it comes once. */
export const introSeenKey = "ahibizz.intro-seen.v1";

/**
 * Sends a guest who opens the installed app for the first time to the intro (/uvod). The page
 * that draws this decides who is a guest; this only checks, on the device, that it runs as the
 * installed app and that the intro was not shown before. Never a rewrite in src/proxy.ts.
 */
export function IntroOnce() {
  const router = useRouter();
  useEffect(() => {
    try {
      const installed =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true ||
        isAhiBizzAndroidLaunch(document.referrer);
      if (installed && !window.localStorage.getItem(introSeenKey)) router.replace("/uvod");
    } catch {
      // Storage is closed (private mode): no intro, rather than one on every start.
    }
  }, [router]);
  return null;
}
