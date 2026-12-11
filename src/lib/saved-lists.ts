import type { PublicDirectoryBusiness } from "../server/directory/types";
import { favoriteId } from "./favorites";

/**
 * Lists in "Sačuvano" (the owner's decision of 2026-12-11): the account's own lists, as Airbnb's
 * wish lists. Private: only the account reads or changes them. A business is in at most one list
 * of an account, and only while it is saved (business_favorite). Migration 0092.
 */

/** The technical limit against filling the database, the same for every membership. */
export const savedListLimits = { lists: 50, items: 200, name: 50 } as const;

/** A list's name as stored: trimmed, 1 to 50 characters, no control characters; else null. */
export function savedListName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").trim();
  const length = Array.from(name).length;
  if (length < 1 || length > savedListLimits.name || /\p{Cc}/u.test(name)) return null;
  return name;
}

/** The characters of a name as the field counts them ("12/50"). */
export function savedListNameLength(value: string) {
  return Array.from(value).length;
}

export type SavedListSummary = {
  id: string;
  name: string;
  /** The saved businesses in it that anyone may see now. */
  count: number;
  /** Up to four of them, newest first, for the collage. */
  preview: PublicDirectoryBusiness[];
};
export type SavedListsOverview = { accountId: string; lists: SavedListSummary[] };
export type SavedListPage = {
  accountId: string;
  list: { id: string; name: string; count: number };
  items: PublicDirectoryBusiness[];
  page: number;
  hasMore: boolean;
};
/** What changed: the lists as they are now, and the list a business went into, if any. */
export type SavedListsResult = SavedListsOverview & { listId?: string };

export class SavedListsClientError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
  }
}

function business(item: unknown): item is PublicDirectoryBusiness {
  const value = item as PublicDirectoryBusiness | null;
  return Boolean(
    value &&
      typeof value === "object" &&
      favoriteId(value.id) &&
      typeof value.title === "string" &&
      value.title.trim() &&
      !("ownerId" in value) &&
      !("status" in value) &&
      !("moderationReturn" in value),
  );
}

/** The overview as the server answers it, or an error for anything else. */
export function readSavedListsOverview(value: unknown, accountId?: string): SavedListsResult {
  const v = value as SavedListsResult | null;
  if (
    !v ||
    typeof v !== "object" ||
    typeof v.accountId !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(v.accountId) ||
    (accountId !== undefined && v.accountId !== accountId) ||
    !Array.isArray(v.lists) ||
    v.lists.length > savedListLimits.lists ||
    (v.listId !== undefined && !favoriteId(v.listId))
  )
    throw new Error("invalid_saved_lists_response");
  const seen = new Set<string>();
  for (const list of v.lists) {
    if (
      !list ||
      !favoriteId(list.id) ||
      seen.has(list.id) ||
      savedListName(list.name) !== list.name ||
      !Number.isInteger(list.count) ||
      list.count < 0 ||
      list.count > savedListLimits.items ||
      !Array.isArray(list.preview) ||
      list.preview.length > 4 ||
      !list.preview.every(business)
    )
      throw new Error("invalid_saved_lists_response");
    seen.add(list.id);
  }
  return {
    accountId: v.accountId,
    lists: v.lists.map((list) => ({
      id: list.id,
      name: list.name,
      count: list.count,
      preview: list.preview,
    })),
    ...(v.listId ? { listId: v.listId } : {}),
  };
}

export function readSavedListPage(value: unknown, accountId: string, page: number): SavedListPage {
  const v = value as SavedListPage | null;
  if (
    !v ||
    typeof v !== "object" ||
    v.accountId !== accountId ||
    v.page !== page ||
    typeof v.hasMore !== "boolean" ||
    !v.list ||
    !favoriteId(v.list.id) ||
    savedListName(v.list.name) !== v.list.name ||
    !Number.isInteger(v.list.count) ||
    !Array.isArray(v.items) ||
    v.items.length > 20 ||
    !v.items.every(business)
  )
    throw new Error("invalid_saved_list_response");
  return v;
}

export type SavedListsApi = ReturnType<typeof createSavedListsApi>;

/** The browser's way to the lists: same origin, no cache, the account it shows named. */
export function createSavedListsApi(request: typeof fetch = fetch) {
  async function json(path: string, accountId: string, init: RequestInit = {}) {
    const response = await request(`/api/saved-lists${path}`, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
      mode: "same-origin",
      redirect: "error",
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        "X-AhiBizz-Account-ID": accountId,
      },
    });
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok)
      throw new SavedListsClientError(
        (data as { code?: string } | null)?.code ?? "SAVED_LISTS_UNAVAILABLE",
        response.status,
      );
    return data;
  }
  const write = (path: string, accountId: string, method: string, body?: unknown) =>
    json(path, accountId, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(20000),
    }).then((data) => readSavedListsOverview(data, accountId));
  return {
    async overview(accountId: string, signal?: AbortSignal) {
      return readSavedListsOverview(await json("", accountId, { signal }), accountId);
    },
    async list(id: string, page: number, accountId: string, signal?: AbortSignal) {
      return readSavedListPage(
        await json(`/${id}?page=${page}`, accountId, { signal }),
        accountId,
        page,
      );
    },
    /** A new list; with a business, that saved business goes into it at once. */
    create(name: string, accountId: string, businessId?: string) {
      return write("", accountId, "POST", businessId ? { name, businessId } : { name });
    },
    rename(id: string, name: string, accountId: string) {
      return write(`/${id}`, accountId, "PATCH", { name });
    },
    remove(id: string, accountId: string) {
      return write(`/${id}`, accountId, "DELETE");
    },
    /** Puts a saved business into this list, out of any other list of the account. */
    add(id: string, businessId: string, accountId: string) {
      return write(`/${id}/businesses/${businessId}`, accountId, "PUT");
    },
    /** Takes a business out of this list; it stays saved. */
    take(id: string, businessId: string, accountId: string) {
      return write(`/${id}/businesses/${businessId}`, accountId, "DELETE");
    },
  };
}

const quoteMarks: Record<string, [string, string]> = {
  bs: ["„", "”"],
  en: ["“", "”"],
  de: ["„", "“"],
  ar: ["«", "»"],
  tr: ["“", "”"],
};
/**
 * A list's name inside a sentence ("Sačuvano u listi „Vikend”"): the reader's quotation marks,
 * isolated so a name in another script never turns the sentence around.
 */
export function quotedListName(name: string, locale: string) {
  const [open, close] = quoteMarks[locale] ?? quoteMarks.bs ?? ["„", "”"];
  return `⁨${open}${name}${close}⁩`;
}
