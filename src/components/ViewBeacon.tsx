"use client";

import { useEffect } from "react";
import type { AnalyticsPart, AnalyticsSource, AnalyticsTouch } from "../lib/account-analytics";
import { visitSourceOf } from "../lib/visit-source";

/** The page and the link the visitor left last inside the app, where the referrer stays old. */
let left: { from: string; sponsored: boolean } | null = null;

/**
 * Remembers which AhiBizz page a link was opened from: pages change without a new document, so
 * the browser's referrer alone would say nothing. Kept in memory only.
 */
export function VisitTrail() {
  useEffect(() => {
    const remember = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link)
        left = {
          from: window.location.href,
          sponsored: link.closest("[data-sponsored]") !== null,
        };
    };
    document.addEventListener("click", remember, true);
    return () => document.removeEventListener("click", remember, true);
  }, []);
  return null;
}

/** Where a business visitor came from, read only from the AhiBizz page they left. */
function visitSource(): AnalyticsSource {
  return visitSourceOf(left?.from ?? document.referrer, window.location.origin, left?.sponsored);
}

function send(body: Record<string, string>) {
  void fetch("/api/views", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
}

/** Counts a tap on call, message, map or web page for the owner. Sends nothing about the visitor. */
export function sendTouch(id: string, touch: AnalyticsTouch) {
  send({ kind: "touch", id, touch });
}

/** Counts that a part of the business (its menu, gallery …) was opened. */
export function sendPart(id: string, part: AnalyticsPart) {
  send({ kind: "part", id, part });
}

const watched: [string, AnalyticsPart][] = [
  ["business-gallery", "gallery"],
  ["business-menu", "menu"],
  ["business-meat-heading", "meat"],
  ["business-appointments", "services"],
  ["business-rentals", "vehicles"],
  ["business-stays", "rooms"],
  ["recenzije", "reviews"],
];

/**
 * Counts the parts of a business page the visitor stopped at: in the middle of the screen a
 * second after the page stood still. The parts arrive one by one, so they are looked up then.
 */
export function PartWatch({ id }: { id: string }) {
  useEffect(() => {
    const sent = new Set<AnalyticsPart>();
    let timer = 0;
    const look = () => {
      const middle = window.innerHeight / 2;
      for (const [anchor, part] of watched) {
        const box = document.getElementById(anchor)?.getBoundingClientRect();
        if (!box?.height || sent.has(part)) continue;
        // A heading stands for the whole part: it counts from the upper half of the screen.
        const bottom = anchor.endsWith("-heading") ? box.top + middle : box.bottom;
        if (box.top > middle || bottom < middle) continue;
        sent.add(part);
        sendPart(id, part);
      }
    };
    const wait = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(look, 1000);
    };
    window.addEventListener("scroll", wait, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", wait);
    };
  }, [id]);
  return null;
}

/**
 * Counts this page once per browser session for its owner's "Pregledi · 30 dana". Sends only
 * which page it is; nothing about the visitor. Storage that is unavailable still sends once.
 */
export function ViewBeacon({ kind, id }: { kind: "person" | "business"; id: string }) {
  useEffect(() => {
    const key = `ahibizz-view:${kind}:${id}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Private windows may refuse storage; the server still ignores an owner's own views.
    }
    send(kind === "business" ? { kind, id, source: visitSource() } : { kind, id });
  }, [kind, id]);
  return null;
}
