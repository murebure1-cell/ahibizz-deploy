import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  activityArrival,
  activityKey,
  inboxShows,
  pulledIn,
  showInboxThreads,
  unreadArrival,
  watchInbox,
} from "../src/lib/arrivals";
import {
  bannerEnterMs,
  bannerLeaveMs,
  bannerVisibleMs,
  crossfadeMs,
  easeDrawer,
  emptyArrivalMs,
  emptyLeaveMs,
  reelStepMs,
  riseMs,
  staggerCap,
  staggerEmptyMs,
  tweenAt,
} from "../src/lib/motion";

const thread = (id: string, unreadCount: number) => ({ id, unreadCount });

test("the first read of a list and another list only set the baseline", () => {
  const first = unreadArrival(null, "personal:1", [thread("a", 3)], null);
  assert.equal(first.arrived, null);
  assert.equal(first.snapshot.counts.get("a"), 3);
  const other = unreadArrival(first.snapshot, "business:1", [thread("b", 2)], null);
  assert.equal(other.arrived, null);
});

test("a conversation whose unread count grew is announced, newest first", () => {
  const base = unreadArrival(null, "k", [thread("a", 0), thread("b", 1)], null).snapshot;
  const next = unreadArrival(base, "k", [thread("c", 1), thread("b", 2), thread("a", 0)], null);
  assert.equal(next.arrived?.id, "c");
  const same = unreadArrival(next.snapshot, "k", [thread("c", 1), thread("b", 2)], null);
  assert.equal(same.arrived, null);
  // Reading a conversation lowers its count and announces nothing.
  assert.equal(unreadArrival(same.snapshot, "k", [thread("c", 0)], null).arrived, null);
});

test("the open conversation is never announced", () => {
  const base = unreadArrival(null, "k", [thread("a", 0), thread("b", 0)], "a").snapshot;
  const next = unreadArrival(base, "k", [thread("a", 4), thread("b", 0)], "a");
  assert.equal(next.arrived, null);
  const later = unreadArrival(next.snapshot, "k", [thread("a", 5), thread("b", 1)], "a");
  assert.equal(later.arrived?.id, "b");
});

const row = (id: string, version: number, unread: boolean) => ({ id, version, unread });

test("notifications: baseline first, then only unseen unread rows", () => {
  const first = activityArrival(null, [row("a", 1, true)]);
  assert.equal(first.arrived, null);
  assert.ok(first.seen.has(activityKey(row("a", 1, true))));
  // A new version of the same notification (another message in a thread) is new.
  const second = activityArrival(first.seen, [row("a", 2, true), row("b", 1, true)]);
  assert.equal(second.arrived?.id, "a");
  // Marking read creates nothing new.
  assert.equal(
    activityArrival(second.seen, [row("a", 2, false), row("b", 1, false)]).arrived,
    null,
  );
  // An unseen row that is already read is not announced.
  assert.equal(activityArrival(second.seen, [row("c", 1, false)]).arrived, null);
});

test("rows wait for a pull only while one is in progress", () => {
  assert.equal(pulledIn(null, "a"), false);
  const before = new Set(["a"]);
  assert.equal(pulledIn(before, "a"), false);
  assert.equal(pulledIn(before, "b"), true);
});

test("the messages screen marks itself open and closed once", () => {
  showInboxThreads(["a"]);
  assert.equal(inboxShows("a"), false);
  const close = watchInbox();
  const second = watchInbox();
  assert.equal(inboxShows("a"), true);
  close();
  close();
  assert.equal(inboxShows("a"), true);
  second();
  assert.equal(inboxShows("a"), false);
});

test("the bell stays quiet only for conversations the open messages screen lists", () => {
  showInboxThreads(["a"]);
  assert.equal(inboxShows("a"), false, "no screen open");
  const close = watchInbox();
  showInboxThreads(["a", "b"]);
  assert.equal(inboxShows("a"), true);
  assert.equal(inboxShows("c"), false, "another inbox, page or filter");
  close();
  assert.equal(inboxShows("a"), false);
  const again = watchInbox();
  assert.equal(inboxShows("a"), false, "a closed screen forgets its list");
  again();
});

test("list, banner and reel timings mirror the tokens in motion.css", () => {
  const css = readFileSync("src/app/motion.css", "utf8");
  const token = (name: string) => {
    const match = css.match(new RegExp(`--${name}:\\s*([0-9.]+)(ms|s);`));
    assert.ok(match, name);
    return Number(match[1]) * (match[2] === "s" ? 1000 : 1);
  };
  assert.equal(emptyLeaveMs, token("motion-base"));
  assert.equal(riseMs, token("motion-rise"));
  assert.equal(staggerEmptyMs, token("stagger-empty"));
  assert.equal(crossfadeMs, token("motion-crossfade"));
  assert.equal(emptyArrivalMs, crossfadeMs + riseMs + staggerCap * staggerEmptyMs);
  assert.equal(bannerEnterMs, token("motion-toast"));
  assert.equal(bannerLeaveMs, token("motion-toast"));
  assert.equal(bannerVisibleMs, 2400);
  assert.equal(reelStepMs, 400);
  assert.match(css, /--ease-drawer:\s*cubic-bezier\(0\.32, 0\.72, 0, 1\)/);
});

test("a tween lands exactly on its end and follows the drawer curve", () => {
  assert.equal(tweenAt(0, 800, 0, reelStepMs, easeDrawer), 0);
  assert.equal(tweenAt(0, 800, reelStepMs, reelStepMs, easeDrawer), 800);
  assert.equal(tweenAt(0, 800, reelStepMs * 3, reelStepMs, easeDrawer), 800);
  assert.equal(tweenAt(100, 900, 50, 0), 900);
  assert.equal(tweenAt(800, 0, -20, reelStepMs, easeDrawer), 800);
  // The drawer curve is front-loaded: most of the way there by half the time.
  assert.ok(tweenAt(0, 100, reelStepMs / 2, reelStepMs, easeDrawer) > 80);
  let last = -1;
  for (let elapsed = 0; elapsed <= reelStepMs; elapsed += 10) {
    const value = tweenAt(0, 100, elapsed, reelStepMs, easeDrawer);
    assert.ok(value >= last);
    last = value;
  }
});
