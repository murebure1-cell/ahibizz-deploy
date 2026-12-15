import type { ArticleCategory } from "../../lib/content-hub";
import type { IconName } from "../Icon";

// Shared by the server pages and the client cards, so it carries no "use client".
/** Each topic's sign; articles carry no pictures. */
export const topicIcons: Record<ArticleCategory, IconName> = {
  vodici: "book",
  poslovanje: "chart",
  sigurnost: "shield",
  novosti: "bell",
};

/** "22. 11. 2026." on Sarajevo's clock, written by hand. */
export function articleDay(value: Date | string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB-u-nu-latn", {
      day: "numeric",
      month: "numeric",
      year: "numeric",
      timeZone: "Europe/Sarajevo",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${Number(parts.day)}. ${Number(parts.month)}. ${parts.year}.`;
}
