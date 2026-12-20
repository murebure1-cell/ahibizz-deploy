import assert from "node:assert/strict";
import test from "node:test";
import { reelLifetimeHours, reelMaxBytes, reelTimeLeft } from "../src/lib/reels";
import { supportTarget } from "../src/lib/support-requests";
import { AccountAccessError } from "../src/server/auth/accounts";
import { parseReelComment } from "../src/server/reels/comments";
import { parseReelEngagement, reelBrowser } from "../src/server/reels/engagement";
import { readReelRange } from "../src/server/reels/range";
import { isModerationCommand, parseReelCommand } from "../src/server/reels/service";
import { verifyReelVideo } from "../src/server/reels/video";

function box(type: string, ...parts: Buffer[]) {
  const total = 8 + parts.reduce((sum, bytes) => sum + bytes.length, 0);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(total);
  header.write(type, 4, 4);
  return Buffer.concat([header, ...parts], total);
}

function fixtureMovie(codec: "avc1" | "hvc1", duration: number) {
  const time = Buffer.alloc(20);
  time.writeUInt32BE(1000, 12);
  time.writeUInt32BE(duration, 16);
  const handler = Buffer.alloc(12);
  handler.write("vide", 8);
  const sample = Buffer.alloc(78);
  sample.writeUInt16BE(1, 6);
  sample.writeUInt16BE(360, 24);
  sample.writeUInt16BE(640, 26);
  const count = Buffer.alloc(8);
  count.writeUInt32BE(1, 4);
  const size = Buffer.alloc(12);
  size.writeUInt32BE(1, 8);
  return Buffer.concat([
    box("ftyp", Buffer.from("isom\x00\x00\x00\x00", "latin1")),
    box("mdat", Buffer.from("test-frame")),
    box(
      "moov",
      box("mvhd", time),
      box("udta", box("meta", Buffer.from("test-private-device-tag"))),
      box(
        "trak",
        box(
          "mdia",
          box("hdlr", handler),
          box("mdhd", time),
          box(
            "minf",
            box("dinf", box("dref", count, box("url ", Buffer.from([0, 0, 0, 1])))),
            box(
              "stbl",
              box("stco", count),
              box("stsz", size),
              box("stsd", count, box(codec, sample, box("avcC", Buffer.alloc(7)))),
            ),
          ),
        ),
      ),
    ),
  ]);
}

test("Reel validation enforces H.264 and duration and strips private container metadata", () => {
  const movie = fixtureMovie("avc1", 2000);
  const length = movie.length;
  assert.deepEqual(verifyReelVideo(movie), { durationMs: 2000, metadataParts: [0] });
  assert.equal(movie.length, length);
  assert.equal(movie.includes(Buffer.from("test-private-device-tag")), false);
  assert.equal(movie.includes(Buffer.from("test-frame")), true);
  for (const input of [
    fixtureMovie("avc1", 90001),
    fixtureMovie("hvc1", 2000),
    Buffer.from("<html>"),
  ]) {
    assert.throws(
      () => verifyReelVideo(input),
      (error: unknown) =>
        error instanceof AccountAccessError && error.code === "REEL_VIDEO_INVALID",
    );
  }
});

test("Byte range support covers native probes, suffixes, seeking and unsatisfiable requests", () => {
  assert.deepEqual(readReelRange(null, 100), { start: 0, end: 99 });
  assert.deepEqual(readReelRange("bytes=0-1", 100), { start: 0, end: 1 });
  assert.deepEqual(readReelRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(readReelRange("bytes=90-", 100), { start: 90, end: 99 });
  assert.deepEqual(readReelRange("bytes=90-200", 100), { start: 90, end: 99 });
  for (const input of ["bytes=100-", "bytes=20-12", "bytes=-0", "bytes=0-1,20-21", "pixels=0-1"]) {
    assert.equal(readReelRange(input, 100), null);
  }
});

test("Reel writes require explicit state and bounded metadata", () => {
  const input = {
    action: "create",
    businessId: "6bd4452f-73fc-4eb5-92d1-f9cf4bf2d57e",
    title: "  Prvi pogled ",
    caption: "Prva linija\r\nDruga linija",
    bytes: reelMaxBytes,
    poster: false,
  };
  assert.deepEqual(parseReelCommand(input), {
    ...input,
    title: "Prvi pogled",
    caption: "Prva linija\nDruga linija",
  });
  for (const invalid of [
    { ...input, bytes: reelMaxBytes + 1 },
    { ...input, title: "  " },
    // Paid Reel publication was removed with the old billing.
    { ...input, priceCredits: 50 },
    { ...input, autoPublish: true },
    { action: "withdraw", expected: "completed" },
    { action: "reject", reason: "" },
  ])
    assert.throws(() => parseReelCommand(invalid), AccountAccessError);
});

test("Reel engagement accepts a closed explicit command shape", () => {
  assert.deepEqual(parseReelEngagement({ action: "view" }), { action: "view" });
  for (const liked of [true, false])
    assert.deepEqual(parseReelEngagement({ action: "like", liked }), { action: "like", liked });
  for (const saved of [true, false])
    assert.deepEqual(parseReelEngagement({ action: "save", saved }), { action: "save", saved });
  for (const value of [
    { action: "view", count: 4 },
    { action: "like", liked: "true" },
    { action: "like" },
    { action: "save" },
    { action: "save", saved: 1 },
    { action: "save", liked: true },
    { action: "save", saved: true, liked: true },
    { action: "toggle" },
    { action: "view", viewer: "other" },
  ])
    assert.throws(() => parseReelEngagement(value), AccountAccessError);
});

test("a Reel comment is one line of 1 to 300 characters with the key of its send", () => {
  const key = "8f3c1a52-1b2c-4d3e-8f40-123456789abc";
  assert.deepEqual(parseReelComment({ key: key.toUpperCase(), text: "  Mašallah.  " }), {
    key,
    text: "Mašallah.",
  });
  assert.equal(parseReelComment({ key, text: "a".repeat(300) }).text.length, 300);
  for (const value of [
    null,
    [],
    { key, text: "" },
    { key, text: "   " },
    { key, text: "a\nb" },
    { key, text: "a".repeat(301) },
    { key, text: 5 },
    { key: "x", text: "a" },
    { text: "a" },
    { key, text: "a", reelId: key },
  ])
    assert.throws(() => parseReelComment(value), AccountAccessError);
});

test("a Reel comment can be reported by its id only", () => {
  const id = "8f3c1a52-1b2c-4d3e-8f40-123456789abc";
  assert.deepEqual(supportTarget("reel_comment", id), { subject: "reel_comment", reference: id });
  assert.equal(supportTarget("reel_comment", "komentar"), null);
});

test("anonymous Reel identity is signed, private, and short lived", () => {
  const secret = "only-reel-fixture-secret-for-signing";
  const now = Date.UTC(2026, 10, 21);
  const generated = reelBrowser(new Headers(), secret, true, now);
  assert.equal(generated.id, null);
  assert.match(
    generated.cookie ?? "",
    /Path=\/api\/reels\/engagement\/; Max-Age=172800; HttpOnly; SameSite=Lax; Secure$/,
  );
  const cookie = generated.cookie?.split(";")[0] ?? "";
  const actual = reelBrowser(new Headers({ cookie }), secret, true, now);
  assert.match(actual.id ?? "", /^[a-f0-9-]{36}$/);
  assert.equal(actual.cookie, null);
  const tampered = `${cookie.slice(0, -3)}xyz`;
  assert.equal(reelBrowser(new Headers({ cookie: tampered }), secret, true, now).id, null);
  assert.equal(reelBrowser(new Headers({ cookie }), secret, true, now + 172_801_000).id, null);
});

test("moderators can remove a published Reel with a reason; owners can clear an expired one", () => {
  assert.deepEqual(parseReelCommand({ action: "remove", reason: "  Kršenje pravila  " }), {
    action: "remove",
    reason: "Kršenje pravila",
  });
  assert.equal(isModerationCommand({ action: "remove", reason: "x" }), true);
  assert.equal(isModerationCommand({ action: "withdraw", expected: "published" }), false);
  assert.throws(() => parseReelCommand({ action: "remove", reason: "" }));
  assert.throws(() => parseReelCommand({ action: "remove" }));
  assert.deepEqual(parseReelCommand({ action: "withdraw", expected: "expired" }), {
    action: "withdraw",
    expected: "expired",
  });
  assert.throws(() => parseReelCommand({ action: "withdraw", expected: "removed" }));
});

test("a published Reel shows how long it stays visible, never past 24 hours", () => {
  const now = Date.UTC(2026, 10, 23, 12);
  assert.equal(reelLifetimeHours, 24);
  assert.equal(reelTimeLeft(new Date(now + 5 * 3600_000 + 60_000).toISOString(), now), "još 5 h");
  assert.equal(reelTimeLeft(new Date(now + 20 * 60_000).toISOString(), now), "još 20 min");
  assert.equal(reelTimeLeft(new Date(now - 1000).toISOString(), now), "ističe sada");
});

test("a used-up reel allowance closes the form and speaks to nobody's gender", async () => {
  const { reelAllowanceSpent, reelAllowanceSpentText, reelPackageLimitText } = await import(
    "../src/lib/reel-allowance"
  );
  const { catalog } = await import("../src/lib/i18n/catalog");
  const week = ["done", "today", "next", "next", "next", "next", "next"] as const;
  const at = (limit: number | null, used: number) => ({
    package: "basic" as const,
    period: "week" as const,
    limit,
    used,
    week: [...week],
  });
  assert.equal(reelAllowanceSpent(null), false);
  assert.equal(reelAllowanceSpent(at(null, 9)), false);
  assert.equal(reelAllowanceSpent(at(3, 2)), false);
  assert.equal(reelAllowanceSpent(at(3, 3)), true);
  assert.equal(reelAllowanceSpent(at(1, 4)), true);
  for (const text of [
    reelAllowanceSpentText("day"),
    reelAllowanceSpentText("week"),
    reelPackageLimitText,
  ]) {
    assert.doesNotMatch(text, /objavio|Iskoristio/);
    assert.deepEqual(Object.keys(catalog[text] ?? {}).sort(), ["ar", "de", "en", "tr"]);
  }
});
