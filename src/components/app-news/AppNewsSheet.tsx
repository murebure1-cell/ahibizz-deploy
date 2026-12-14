"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type AppNewsView, appNewsChrome } from "../../lib/app-news";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { AppNewsCard, isolatedTitle } from "./AppNewsCard";

/**
 * The announcements closed in this tab. A page drawn before the answer reached the server, or
 * one the browser kept, still carries the announcement; it does not come up a second time.
 */
const closedHere = new Set<string>();

/**
 * The newest announcement the person has not seen, as a sheet from the foot of the screen on a
 * phone and a window on a computer (ui/Sheet.tsx: focus goes into it and back, Escape and a
 * press beside it close it, its title is the dialog's name). It waits until the page stands,
 * never comes over the opening animation, another sheet or a field somebody is typing in, and
 * comes up once: however it is closed, the server is told, and the announcement and every older
 * one are seen for the whole account. It sends nothing else anywhere.
 */
export function AppNewsSheet({ actor, news }: { actor: string; news: AppNewsView }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const told = useRef(false);

  useEffect(() => {
    if (closedHere.has(news.id)) return;
    const root = document.documentElement;
    // The home's opening animations cover the page while they play (LogoIntro, LogoColdOpen).
    const covered = () => root.dataset.intro === "play" || root.dataset.cold === "play";
    let timer = 0;
    let watch: MutationObserver | null = null;
    const show = () => {
      if (closedHere.has(news.id)) return;
      // Something else has the person's attention: it comes on the next page instead.
      if (
        document.querySelector("dialog[open]") ||
        document.activeElement?.matches("input, textarea, select")
      )
        return;
      setOpen(true);
    };
    timer = window.setTimeout(() => {
      if (!covered()) {
        show();
        return;
      }
      watch = new MutationObserver(() => {
        if (covered()) return;
        watch?.disconnect();
        timer = window.setTimeout(show, 400);
      });
      watch.observe(root, { attributes: true, attributeFilter: ["data-intro", "data-cold"] });
    }, 700);
    return () => {
      window.clearTimeout(timer);
      watch?.disconnect();
    };
  }, [news.id]);

  const close = useCallback(() => {
    setOpen(false);
    // The dialog's own closing calls this once more; the server is told once.
    if (told.current) return;
    told.current = true;
    closedHere.add(news.id);
    // keepalive: the answer still leaves when the announcement's button changes the page.
    void fetch("/api/app-news/seen", {
      method: "POST",
      cache: "no-store",
      keepalive: true,
      headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": actor },
      body: JSON.stringify({ id: news.id }),
    }).catch(() => {
      // Not recorded (no network): the announcement comes again when the app is next opened.
    });
  }, [actor, news.id]);

  return (
    <Sheet
      open={open}
      onClose={close}
      title={isolatedTitle(news.title)}
      closeLabel={t(appNewsChrome.close)}
    >
      <AppNewsCard
        news={news}
        words={{ kicker: t(appNewsChrome.kicker), done: t(appNewsChrome.done) }}
        onClose={close}
        onFollow={close}
      />
    </Sheet>
  );
}
