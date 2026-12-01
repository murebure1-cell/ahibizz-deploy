/**
 * What polling brought that is new, for the top banner and the bell's dot (AnimObavijest).
 * Pure decisions only: the first read of a list is the baseline and never announces anything.
 */

/** Unread counts per conversation for one list (inbox, page and filter). */
export type UnreadSnapshot = { key: string; counts: Map<string, number> };

/**
 * The first conversation (in list order, newest first) whose unread count grew since the last
 * read of the same list. The open conversation is never announced; a different list or the first
 * read only sets the baseline.
 */
export function unreadArrival<T extends { id: string; unreadCount: number }>(
  previous: UnreadSnapshot | null,
  key: string,
  threads: readonly T[],
  openId: string | null,
): { snapshot: UnreadSnapshot; arrived: T | null } {
  const snapshot: UnreadSnapshot = {
    key,
    counts: new Map(threads.map((thread) => [thread.id, thread.unreadCount])),
  };
  if (!previous || previous.key !== key) return { snapshot, arrived: null };
  const arrived =
    threads.find(
      (thread) =>
        thread.id !== openId &&
        thread.unreadCount > 0 &&
        thread.unreadCount > (previous.counts.get(thread.id) ?? 0),
    ) ?? null;
  return { snapshot, arrived };
}

/** One notification as the activity list names it: a changed version is a new event. */
export function activityKey(row: { id: string; version: number }): string {
  return `${row.id}:${row.version}`;
}

/**
 * The newest unread notification not seen in the previous read. `seen` is null before the first
 * read, which only records the baseline. Reading a notification never makes another one new.
 */
export function activityArrival<T extends { id: string; version: number; unread: boolean }>(
  seen: ReadonlySet<string> | null,
  items: readonly T[],
): { seen: Set<string>; arrived: T | null } {
  const next = new Set(items.map(activityKey));
  if (!seen) return { seen: next, arrived: null };
  return {
    seen: next,
    arrived: items.find((row) => row.unread && !seen.has(activityKey(row))) ?? null,
  };
}

/**
 * Rows that arrived with a pull to refresh: present now, absent when the pull began. They wait
 * for the list to settle before they rise. Without a pull in progress nothing is held back.
 */
export function pulledIn(before: ReadonlySet<string> | null, id: string): boolean {
  return before !== null && !before.has(id);
}

/*
 * The messages screen announces new messages itself, but only for the conversations it lists
 * (one inbox, page and filter) and the one it has open. The notification watcher leaves exactly
 * those to it; a message in another inbox, page or filter still gets its banner.
 */
let inboxWatchers = 0;
let inboxShown: ReadonlySet<string> = new Set();

/** Marks the messages screen as open; call the returned function when it closes. */
export function watchInbox(): () => void {
  inboxWatchers += 1;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    inboxWatchers = Math.max(0, inboxWatchers - 1);
    if (inboxWatchers === 0) inboxShown = new Set();
  };
}

/** The open messages screen lists these conversations now (and has the open one in view). */
export function showInboxThreads(ids: Iterable<string>) {
  inboxShown = new Set(ids);
}

/** True while a messages screen is open. */
export function inboxWatched(): boolean {
  return inboxWatchers > 0;
}

/** True when an open messages screen lists this conversation and will announce it itself. */
export function inboxShows(threadId: string): boolean {
  return inboxWatchers > 0 && inboxShown.has(threadId);
}
