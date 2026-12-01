/**
 * Per-administrator conveniences kept in this browser only: the order of the overview tiles and
 * the alerts put off for later. Losing them changes nothing on the server; every read and write
 * is guarded, because storage can be missing, full or blocked.
 */
export function adminStorageKey(accountId: string, name: "raspored" | "odgodi"): string {
  return `ahibizz-admin:${accountId}:${name}`;
}

/** Moves one item; an index outside the list leaves the list as it was. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const result = [...items];
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    from >= result.length ||
    to < 0 ||
    to >= result.length ||
    from === to
  )
    return result;
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item as T);
  return result;
}

/**
 * A stored order, checked against the tiles that exist now: unknown and repeated ids are dropped,
 * and tiles added since are put at the end in their default place.
 */
export function readOrder(stored: unknown, defaults: readonly string[]): string[] {
  if (!Array.isArray(stored)) return [...defaults];
  const known = new Set(defaults);
  const seen = new Set<string>();
  const order: string[] = [];
  for (const id of stored)
    if (typeof id === "string" && known.has(id) && !seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  for (const id of defaults) if (!seen.has(id)) order.push(id);
  return order;
}

/** Alerts put off until a moment; past moments and malformed entries are dropped. */
export function readSnoozed(stored: unknown, now: number): Record<string, number> {
  const result: Record<string, number> = {};
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return result;
  for (const [id, until] of Object.entries(stored).slice(0, 500))
    if (
      id.length <= 200 &&
      typeof until === "number" &&
      Number.isFinite(until) &&
      until > now &&
      until < now + 31 * 86_400_000
    )
      result[id] = until;
  return result;
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;
function storage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
export function loadStored(key: string, store: StorageLike | null = storage()): unknown {
  try {
    const raw = store?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function saveStored(key: string, value: unknown, store: StorageLike | null = storage()) {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is a convenience: the screen keeps working with the order in memory.
  }
}
