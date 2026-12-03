export type DirectorySearchParams = Partial<
  Record<
    | "q"
    | "mjesto"
    | "categoryId"
    | "subcategoryId"
    | "istaknute"
    | "otvoreno"
    | "sestre"
    | "zene"
    | "red"
    | "page",
    string | string[]
  >
>;

/**
 * A home row that reads more than one category opens the search with the same sources
 * ("Autoservisi": Auto-moto servisi with Automehaničar and Autoelektričar, which sit under it
 * since migration 0076 and are still named, so older links keep the same results).
 */
export const searchRows = { autoservisi: "autoServices" } as const;
export type SearchRow = keyof typeof searchRows;
export function searchRow(value: unknown): SearchRow | null {
  return typeof value === "string" && Object.hasOwn(searchRows, value)
    ? (value as SearchRow)
    : null;
}

/** Carry only directory filters between results and public profiles. */
export function directorySearchSuffix(params: DirectorySearchParams): string {
  const values = new URLSearchParams();
  for (const [key, limit] of [
    ["q", 120],
    ["mjesto", 100],
    ["categoryId", 128],
    ["subcategoryId", 128],
  ] as const) {
    const raw = params[key];
    const value = typeof raw === "string" ? raw.trim().slice(0, limit) : "";
    if (value) values.set(key, value);
  }
  if (params.istaknute === "sve" || params.istaknute === "kategorija" || params.istaknute === "1")
    values.set("istaknute", params.istaknute);
  if (params.otvoreno === "1") values.set("otvoreno", "1");
  if (params.sestre === "1") values.set("sestre", "1");
  if (params.zene === "1") values.set("zene", "1");
  const row = searchRow(params.red);
  if (row) values.set("red", row);
  if (typeof params.page === "string" && /^\d{1,3}$/.test(params.page)) {
    const page = Number(params.page);
    if (page > 1 && page <= 500) values.set("page", String(page));
  }
  return values.size ? `?${values}` : "";
}
