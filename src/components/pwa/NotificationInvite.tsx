"use client";

import { useEffect, useState } from "react";
import { isAhiBizzAndroidLaunch } from "../../lib/android-association";
import { deviceSetupKey, invitesPush, pushInviteKey } from "../../lib/push-invite";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { pushApi } from "./DevicePush";
import styles from "./notification-invite.module.css";

type Device = {
  publicKey: string;
  reg: ServiceWorkerRegistration;
  sub: PushSubscription | null;
};

/**
 * "Uključi obavijesti": a sheet that says what notifications on this device are for, before the
 * device asks its own question. It comes up by itself at most once per device (lib/push-invite.ts),
 * shortly after the member starts using the account, and never again whatever the answer; the
 * switch in Postavke stays. The device's question comes only from the press on its button.
 */
export function NotificationInvite({ actor }: { actor: string }) {
  const t = useT();
  const toast = useToast();
  const [device, setDevice] = useState<Device | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    let timer = 0;
    let gone = false;
    const events = ["pointerdown", "keydown", "scroll"] as const;
    // Never the first thing the screen shows: only after the first tap, key or scroll.
    const begin = () => {
      for (const name of events) window.removeEventListener(name, begin);
      timer = window.setTimeout(() => void offer(), 2500);
    };
    async function offer() {
      try {
        const standalone =
          matchMedia("(display-mode: standalone)").matches ||
          (navigator as Navigator & { standalone?: boolean }).standalone === true ||
          isAhiBizzAndroidLaunch(document.referrer);
        const ios =
          /iPhone|iPad|iPod/.test(navigator.userAgent) ||
          (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
        const supported =
          window.isSecureContext &&
          "serviceWorker" in navigator &&
          "PushManager" in window &&
          "Notification" in window &&
          (!ios || standalone);
        if (
          !invitesPush({
            supported,
            permission: supported ? Notification.permission : "denied",
            shown: localStorage.getItem(pushInviteKey) !== null,
            standalone,
            setupClosed: localStorage.getItem(deviceSetupKey) === "dismissed",
          })
        )
          return;
        // The device is read before the sheet opens, so the press itself can ask the device:
        // Safari takes the question only straight from a press.
        const config = await pushApi("config", actor);
        if (config.accountId !== actor || typeof config.publicKey !== "string") return;
        const registration =
          (await navigator.serviceWorker.getRegistration("/")) ??
          (await navigator.serviceWorker.register("/sw.js", {
            scope: "/",
            updateViaCache: "none",
          }));
        const reg = registration.active
          ? registration
          : await Promise.race([
              navigator.serviceWorker.ready,
              new Promise<never>((_, reject) => {
                window.setTimeout(() => reject(new Error("PUSH_UNAVAILABLE")), 10000);
              }),
            ]);
        const sub = await reg.pushManager.getSubscription();
        // Already on for this account on this device: there is nothing to invite to.
        if (sub && (await pushApi("status", actor, sub)).enabled === true) return;
        if (gone) return;
        // Never over another sheet or a field somebody is typing in; it comes on the next page.
        if (
          document.querySelector("dialog[open]") ||
          document.activeElement?.matches("input, textarea, select")
        )
          return;
        // Written when the sheet shows, not when it is answered: closed or refused, it stays away.
        localStorage.setItem(pushInviteKey, String(Date.now()));
        setDevice({ publicKey: config.publicKey, reg, sub });
        setOpen(true);
      } catch {
        // Storage is closed or notifications cannot be read: no invitation, rather than one on
        // every page.
      }
    }
    for (const name of events) window.addEventListener(name, begin, { passive: true, once: true });
    return () => {
      gone = true;
      for (const name of events) window.removeEventListener(name, begin);
      window.clearTimeout(timer);
    };
  }, [actor]);

  async function enable() {
    if (!device || busy) return;
    setBusy(true);
    setNote("");
    try {
      // subscribe is called directly from the tap: Safari requires transient user activation.
      const sub =
        device.sub ??
        (await device.reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: device.publicKey,
        }));
      await pushApi("subscribe", actor, sub);
      setOpen(false);
      toast(t("Obavijesti su uključene."));
    } catch {
      // Refused at the device's own question: the sheet leaves and nothing more is said.
      if (Notification.permission === "denied") setOpen(false);
      else setNote(t("Obavijesti nisu uključene. Pokušaj ponovo ili ih uključi u Postavkama."));
    } finally {
      setBusy(false);
    }
  }

  const kinds: { icon: IconName; title: string; sub: string }[] = [
    { icon: "message", title: t("Poruke"), sub: t("Nova poruka") },
    {
      icon: "calendar",
      title: t("Termini i rezervacije"),
      sub: t("Zahtjevi, potvrde, otkazivanja"),
    },
    { icon: "people", title: t("Prijatelji"), sub: t("Novi zahtjev, prihvaćen zahtjev") },
    { icon: "film", title: t("Reels"), sub: t("Objava ili odbijanje reela") },
  ];
  return (
    <Sheet
      open={open}
      onClose={() => setOpen(false)}
      title={t("Uključi obavijesti")}
      closeLabel={t("Zatvori")}
    >
      <div className={styles.invite} data-design="notification-invite">
        <p className={styles.lead}>{t("Na ovaj uređaj ti javljamo samo ono što se tiče tebe.")}</p>
        <ul className={styles.kinds}>
          {kinds.map((kind) => (
            <li key={kind.icon}>
              <Icon name={kind.icon} aria-hidden="true" />
              <span>
                <strong>{kind.title}</strong>
                <span>{kind.sub}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className={styles.note}>
          {t(
            "Uređaj će te zatim pitati za dozvolu. Vrste obavijesti biraš i isključuješ u Postavkama, kad god želiš.",
          )}
        </p>
        {note && (
          <p className={styles.failure} role="alert">
            {note}
          </p>
        )}
        <div className={styles.actions}>
          <button
            type="button"
            className="button button-ink button-block"
            disabled={busy}
            onClick={() => void enable()}
          >
            {busy ? t("Uključujem…") : t("Uključi obavijesti")}
          </button>
          <button
            type="button"
            className="button button-soft button-block"
            disabled={busy}
            onClick={() => setOpen(false)}
          >
            {t("Ne sada")}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
