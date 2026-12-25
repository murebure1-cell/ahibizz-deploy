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
