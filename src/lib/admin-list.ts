/** Where a list of the administration stands, kept in its address: Back returns to the same rows. */
export type ListView<Filter extends string = string> = { show: Filter; q: string; page: number };

/** The view an address asks for; the same names in the page's address and in its read. */
export function readListView<Filter extends string>(
  params: URLSearchParams,
  filters: Readonly<Record<Filter, unknown>>,
  first: Filter,
): ListView<Filter> {
  const asked = params.get("prikaz");
  const page = Number(params.get("strana") ?? 1);
  return {
    show: asked && Object.hasOwn(filters, asked) ? (asked as Filter) : first,
    q: (params.get("trazi") ?? "").trim().slice(0, 100),
    page: Number.isSafeInteger(page) && page > 0 && page <= 1000 ? page : 1,
  };
}

/** The same view as a query; what the list opens with anyway is left out. */
export function listViewQuery({ show, q, page }: ListView, first: string): string {
  const query = new URLSearchParams();
  if (show !== first) query.set("prikaz", show);
  if (q) query.set("trazi", q);
  if (page > 1) query.set("strana", String(page));
  return query.toString();
}
