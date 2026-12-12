/**
 * "Moje djelatnosti" as the owner chose to see it: photo cards or a compact list, remembered on
 * the device, and a search over what is already loaded (name, place, category).
 */
export type BusinessListView = "cards" | "list";
export const businessListViewKey = "ahibizz.owner-businesses-view.v1";

/** Anything but a stored "list" is the photo cards, the view the screen was drawn with. */
export function readBusinessListView(value: unknown): BusinessListView {
  return value === "list" ? "list" : "cards";
}

/** Lower case without marks, so "cevabdzinica" finds "Ćevabdžinica" and "dom" finds "Đom". */
function fold(value: string) {
  return value.normalize("NFD").toLowerCase().replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

/** Every word of the query stands somewhere in the business's name, place or category. */
export function matchesBusinessSearch(
  query: string,
  fields: readonly (string | null | undefined)[],
): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = fold(fields.filter(Boolean).join(" "));
  return words.every((word) => text.includes(word));
}
