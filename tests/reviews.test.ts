import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  createReviewsAdminApi,
  createReviewsApi,
  ReviewsClientError,
  readGuestName,
  readGuestReview,
  readOwnReviewState,
  readPublicReview,
  readReviewModerationPage,
  readReviewPage,
  readReviewSummary,
  readVisitDate,
  reviewToday,
  shortReviewName,
} from "../src/lib/reviews";
import { businessReviewsProjection } from "../src/server/reviews/projection";
import { commandInput, ReviewsAccessError } from "../src/server/reviews/validation";

const id = "00000000-0000-4000-8000-000000000001",
  key = randomUUID();
const review = {
  id,
  rating: 5,
  text: "Odlična usluga.",
  createdAt: "2026-11-17T10:00:00.000Z",
  updatedAt: "2026-11-17T10:00:00.000Z",
  author: { id: null, name: "Kenan PRIVATE", photoVersion: 3, email: "private@fixture.invalid" },
  email: "must-not-leak",
};
const longText = "Iskustvo: brzo, uredno i ljubazno, cijena kao na stranici.";
const input = {
  rating: 5,
  text: `  ${longText}  `,
  visitDate: "2026-11-20",
  expectedVersion: 0,
  idempotencyKey: key,
};
test("review validates bounded plain text, rating and strict command fields", () => {
  assert.equal(commandInput(input, "save").text, longText);
  // Any length goes (migration 0083): a short recommendation is a review too.
  assert.equal(commandInput({ ...input, text: "Topla preporuka" }, "save").text, "Topla preporuka");
  for (const value of [
    { ...input, rating: 0 },
    { ...input, rating: 6 },
    { ...input, rating: 1.5 },
    { ...input, text: "" },
    { ...input, text: "a".repeat(2001) },
    { ...input, text: `<script>${longText}` },
    { ...input, visitDate: undefined },
    { ...input, visitDate: "2019-12-31" },
    { ...input, text: "abc\u202e" },
    { ...input, authorId: "other" },
    { ...input, expectedVersion: -1 },
    { ...input, idempotencyKey: "x" },
  ])
    assert.throws(() => commandInput(value, "save"), ReviewsAccessError);
});
test("withdraw and moderation demand positive CAS version and bounded reason", () => {
  assert.throws(() => commandInput({ expectedVersion: 0, idempotencyKey: key }, "withdraw"));
  for (const reason of ["", "x".repeat(501), "<b>why</b>"])
    assert.throws(() =>
      commandInput({ hidden: true, reason, expectedVersion: 1, idempotencyKey: key }, "moderate"),
    );
  assert.equal(
    commandInput(
      { hidden: false, reason: "Provjereno", expectedVersion: 1, idempotencyKey: key },
      "moderate",
    ).hidden,
    false,
  );
});
test("private author projection discards private identity, photo and unexpected fields", () => {
  const value = readPublicReview(review);
  assert.deepEqual(value.author, { id: null, name: "Kenan P.", photoVersion: null });
  assert.equal(JSON.stringify(value).includes("PRIVATE"), false);
  assert.equal("email" in value, false);
});
test("public author projection whitelists opt-in person id and name", () => {
  assert.deepEqual(
    readPublicReview({
      ...review,
      author: { id: "public-person", name: "Javno ime", photoVersion: 2, email: "never" },
    }).author,
    { id: "public-person", name: "Javno ime", photoVersion: 2 },
  );
});
test("summary accepts real count/sum and rejects impossible or coerced aggregates", () => {
  assert.deepEqual(readReviewSummary({ count: 0, sum: 0, average: 5 }), { count: 0, sum: 0 });
  assert.deepEqual(readReviewSummary({ count: 3, sum: 12 }), { count: 3, sum: 12 });
  for (const value of [
    { count: 0, sum: 1 },
    { count: 2, sum: 1 },
    { count: 2, sum: 11 },
    { count: "1", sum: 5 },
    { count: 1, sum: 1.5 },
  ])
    assert.throws(() => readReviewSummary(value));
});
test("tags are optional, known, each once and in the list's order", () => {
  assert.equal(commandInput(input, "save").tags, undefined);
  assert.deepEqual(commandInput({ ...input, tags: [] }, "save").tags, []);
  assert.deepEqual(commandInput({ ...input, tags: ["good_price", "tasty"] }, "save").tags, [
    "tasty",
    "good_price",
  ]);
  for (const tags of [
    ["nope"],
    ["tasty", "tasty"],
    ["tasty", "friendly", "clean", "fast", "good_price", "tasty"],
    "tasty",
    null,
    [1],
  ])
    assert.throws(() => commandInput({ ...input, tags }, "save"), ReviewsAccessError);
  // Tags belong to saving only.
  assert.throws(() =>
    commandInput({ expectedVersion: 1, idempotencyKey: key, tags: [] }, "withdraw"),
  );
});
test("the bars must add up to the count; tags and photos default to none", () => {
  const page = (summary: unknown) =>
    readReviewPage({ items: [], page: 1, hasMore: false, summary });
  const byRating = { 1: 0, 2: 1, 3: 0, 4: 0, 5: 2, 6: 9 };
  assert.deepEqual(page({ count: 3, sum: 12, byRating }).summary, {
    count: 3,
    sum: 12,
    byRating: { 1: 0, 2: 1, 3: 0, 4: 0, 5: 2 },
  });
  assert.deepEqual(page({ count: 3, sum: 12 }).summary, { count: 3, sum: 12 });
  for (const wrong of [
    { 1: 0, 2: 1, 3: 0, 4: 0, 5: 1 },
    { 1: 0, 2: 1, 3: 0, 4: 0 },
    { 1: -1, 2: 2, 3: 0, 4: 0, 5: 2 },
    { 1: "0", 2: 1, 3: 0, 4: 0, 5: 2 },
    null,
  ])
    assert.throws(() => page({ count: 3, sum: 12, byRating: wrong }));
  const plain = readPublicReview(review);
  assert.deepEqual([plain.tags, plain.photos], [[], []]);
  const photo = { slot: 2, version: 7, width: 1200, height: 900, bytes: "never" };
  const full = readPublicReview({ ...review, tags: ["fast", "tasty"], photos: [photo] });
  assert.deepEqual(full.tags, ["tasty", "fast"]);
  assert.deepEqual(full.photos, [{ slot: 2, version: 7, width: 1200, height: 900 }]);
  assert.throws(() => readPublicReview({ ...review, tags: ["nope"] }));
  assert.throws(() => readPublicReview({ ...review, photos: [{ ...photo, slot: 4 }] }));
  assert.throws(() => readPublicReview({ ...review, photos: [photo, photo, photo, photo] }));
});
test("shared SQL projection excludes withdrawn, hidden and current self ownership", () => {
  const sql = businessReviewsProjection("business");
  assert.match(sql, /business\.id/);
  assert.match(sql, /NOT r.withdrawn AND NOT r.hidden/);
  assert.match(sql, /r.author_user_id IS DISTINCT FROM business.owner_user_id/);
  assert.match(sql, /LEFT JOIN auth_user a/);
  assert.match(sql, /r.author_user_id IS NULL AND r.guest_confirmed_at IS NOT NULL/);
  assert.match(sql, /approval='approved'/);
  assert.match(sql, /emailVerified/);
  assert.throws(() => businessReviewsProjection("b; DROP TABLE"));
});
test("real fetch adapter sends same-origin actor-bound CAS and preserves command keys", async () => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const api = createReviewsApi((async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json({ id, version: 1, secret: "never" });
  }) as typeof fetch);
  assert.deepEqual(await api.save(id, input, "alice"), { id, version: 1 });
  await api.save(id, input, "alice");
  assert.equal(calls[0]?.url, `/api/reviews/businesses/${id}/own`);
  assert.equal(calls[0]?.init?.credentials, "same-origin");
  assert.equal(calls[0]?.init?.cache, "no-store");
  assert.equal(new Headers(calls[0]?.init?.headers).get("X-AhiBizz-Account-ID"), "alice");
  assert.equal(calls[0]?.init?.body, calls[1]?.init?.body);
});
test("real fetch adapter parses public list and own data without email leakage", async () => {
  const api = createReviewsApi((async (url) =>
    Response.json(
      String(url).endsWith("/own")
        ? { accountId: "alice", canReview: true, review: null, email: "never" }
        : {
            items: [review],
            page: 1,
            hasMore: false,
            summary: { count: 1, sum: 5 },
            ownerEmail: "never",
          },
    )) as typeof fetch);
  assert.equal((await api.list(id)).items[0]?.author.name, "Kenan P.");
  assert.deepEqual(await api.own(id), { accountId: "alice", canReview: true, review: null });
});
test("real fetch adapter transports withdrawal separately and rejects HTTP failures", async () => {
  let init: RequestInit | undefined;
  const api = createReviewsApi((async (_, options) => {
    init = options;
    return Response.json({ code: "VERSION_CONFLICT" }, { status: 409 });
  }) as typeof fetch);
  await assert.rejects(
    api.withdraw(id, { expectedVersion: 1, idempotencyKey: key }, "alice"),
    (e: unknown) => e instanceof ReviewsClientError && e.code === "VERSION_CONFLICT",
  );
  assert.equal(init?.method, "POST");
});
test("admin adapter preserves reason, version, actor, and never changes score", async () => {
  const calls: { url: string; body: unknown }[] = [];
  const api = createReviewsAdminApi((async (url, options) => {
    calls.push({ url: String(url), body: options?.body ? JSON.parse(String(options.body)) : null });
    return Response.json({ id, version: 2 });
  }) as typeof fetch);
  await api.moderate(
    id,
    { hidden: true, reason: "Neprimjeren sadržaj", expectedVersion: 1, idempotencyKey: key },
    "admin",
  );
  assert.match(calls[0]?.url ?? "", /\/moderate$/);
  assert.equal("rating" in ((calls[0]?.body ?? {}) as object), false);
});
test("admin GET binds the displayed actor before dispatch and forwards cancellation", async () => {
  let observed: RequestInit | undefined;
  const api = createReviewsAdminApi((async (_, init) => {
    observed = init;
    return Response.json({ items: [], page: 1, hasMore: false, accountId: "admin" });
  }) as typeof fetch);
  const controller = new AbortController();
  await api.list(1, "admin", controller.signal);
  assert.equal(new Headers(observed?.headers).get("X-AhiBizz-Account-ID"), "admin");
  assert.equal(observed?.signal, controller.signal);
  assert.equal(observed?.cache, "no-store");
});

test("readers accept the visit day, the proof mark and a guest author", () => {
  const value = readPublicReview({
    ...review,
    visitDate: "2026-11-28",
    withProof: true,
    author: { id: null, name: "Amra Primjer", photoVersion: null, guest: true },
  });
  assert.equal(value.visitDate, "2026-11-28");
  assert.equal(value.withProof, true);
  assert.deepEqual(value.author, {
    id: null,
    name: "Amra Primjer",
    photoVersion: null,
    guest: true,
  });
  // An older answer without the new fields still reads.
  assert.equal(readPublicReview(review).visitDate, null);
  assert.equal(readPublicReview(review).withProof, false);
  assert.throws(() => readPublicReview({ ...review, visitDate: "28.11.2026" }));
  const own = readOwnReviewState({
    accountId: "alice",
    canReview: true,
    review: {
      id,
      rating: 4,
      text: "x",
      withdrawn: false,
      hidden: true,
      version: 2,
      visitDate: "2026-11-20",
      hiddenReason: "Lažna recenzija.",
      proof: "pending",
    },
  });
  assert.equal(own.review?.hiddenReason, "Lažna recenzija.");
  assert.equal(own.review?.proof, "pending");
  const page = readReviewModerationPage({
    accountId: "admin",
    page: 1,
    hasMore: false,
    items: [
      {
        ...review,
        businessId: id,
        businessTitle: "Salon",
        version: 1,
        hidden: false,
        withdrawn: false,
        guest: { confirmed: false },
        proof: { decision: null },
      },
    ],
  });
  assert.deepEqual(page.items[0]?.guest, { confirmed: false });
  assert.deepEqual(page.items[0]?.proof, { decision: null });
});
test("a guest's review needs a two-word name, an address, some text and a past visit day", () => {
  const today = "2026-11-30";
  const good = {
    name: "  Amra   Primjer ",
    email: "Amra@Primjer.invalid",
    rating: 4,
    text: longText,
    visitDate: "2026-11-30",
  };
  const read = readGuestReview(good, today);
  assert.ok(read.ok);
  if (read.ok) {
    assert.equal(read.value.name, "Amra Primjer");
    assert.equal(read.value.email, "amra@primjer.invalid");
  }
  for (const [change, field] of [
    [{ name: "Amra" }, "name"],
    [{ name: "A <b>" }, "name"],
    [{ email: "nije-adresa" }, "email"],
    [{ rating: 6 }, "rating"],
    [{ text: "   " }, "text"],
    [{ visitDate: "2026-12-01" }, "visitDate"],
    [{ visitDate: "2019-12-31" }, "visitDate"],
  ] as const) {
    const result = readGuestReview({ ...good, ...change }, today);
    assert.ok(!result.ok && result.fields.includes(field), field);
  }
  assert.equal(readGuestReview({ ...good, extra: 1 }, today).ok, false);
  assert.equal(readGuestName("Ime Prezime"), "Ime Prezime");
  assert.equal(readVisitDate("2026-02-29", today), null);
  assert.equal(readVisitDate("2024-02-29", today), "2024-02-29");
  assert.match(reviewToday(Date.UTC(2026, 10, 30, 23, 30)), /^2026-12-01$/);
});

test("a hidden profile's review carries the first name and an initial", () => {
  assert.equal(shortReviewName("Kenan Kupac"), "Kenan K.");
  assert.equal(shortReviewName("  Amra   Hadžić  Begić "), "Amra B.");
  assert.equal(shortReviewName("šejla čolić"), "šejla Č.");
  assert.equal(shortReviewName("Kenan"), "Kenan");
  assert.equal(shortReviewName("   "), "Korisnik AhiBizza");
  assert.equal(shortReviewName(shortReviewName("   ")), "Korisnik AhiBizza");
  assert.equal(shortReviewName("  Korisnik AhiBizza "), "Korisnik AhiBizza");
  // Idempotent: a name the server already shortened passes unchanged.
  assert.equal(shortReviewName("Kenan K."), "Kenan K.");
  const address = "reviewer+name@example.invalid";
  for (const name of [address, `${address} Prezime`]) {
    const parsed = readPublicReview({ ...review, author: { id: null, name, photoVersion: null } });
    assert.deepEqual(parsed.author, { id: null, name: "Korisnik AhiBizza", photoVersion: null });
    assert.ok(!JSON.stringify(parsed).includes(address));
  }
});
