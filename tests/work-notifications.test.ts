import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  activityLabel,
  activityTarget,
  activityText,
  adminActivityPath,
} from "../src/lib/activity";
import { noticeEmailKinds, noticeMailContent } from "../src/server/mail/notice";

const sql = readFileSync("db/migrations/0110_work_notifications.sql", "utf8");

test("0110 turns every work notification back on and leaves marketing alone", () => {
  for (const choice of [
    "push_messages",
    "push_bookings",
    "push_reels",
    "push_connections",
    "push_offers",
    "email_messages",
    "email_reviews",
  ])
    assert.match(sql, new RegExp(`${choice} = true`));
  const update = sql.slice(sql.indexOf("UPDATE auth_account_preferences"), sql.indexOf(";"));
  assert.doesNotMatch(update, /marketing|newsletter|ad_/i);
});

test("the administration is told of a business, changes, a Reel and a review", () => {
  for (const action of ["business", "changes", "reel", "review"])
    assert.match(sql, new RegExp(`queue_admin_activity\\('${action}'`));
  assert.match(sql, /u\.role='owner' OR u\.founder OR u\.account_kind='administration'/);
  assert.ok(noticeEmailKinds.includes("admin-waiting"));
  assert.ok(noticeEmailKinds.includes("reel-decided"));
});

test("each waiting thing has a label and leads to the place it is decided", () => {
  const row = {
    id: "a",
    version: 1,
    kind: "admin" as const,
    subjectId: "00000000-0000-4000-8000-000000000001",
    businessId: "00000000-0000-4000-8000-000000000002",
    businessTitle: "Ali baba",
    subjectName: null,
    personId: null,
    startsAt: null,
    timezone: null,
    ownerSide: false,
    happenedAt: "2026-12-18",
    unread: true,
  };
  assert.equal(activityLabel({ kind: "admin", action: "reel" }), "Reel čeka pregled");
  assert.equal(activityTarget({ ...row, action: "reel" }), "/administracija/reels");
  assert.equal(activityTarget({ ...row, action: "review" }), "/administracija?odjeljak=recenzije");
  assert.equal(adminActivityPath("business"), "/administracija?odjeljak=pregled");
  // A fault and a held payment (0132) carry no business.
  assert.equal(activityTarget({ ...row, action: "problem" }), "/administracija/stanje");
  assert.equal(activityTarget({ ...row, action: "payment" }), "/administracija?odjeljak=uplate");
  assert.equal(
    activityText({ ...row, action: "payment", businessTitle: null }, (text) => text),
    "Otvori Kredite i uplate i provjeri je: član možda nema ono što je platio.",
  );
  assert.equal(
    activityLabel({ kind: "business", action: "published" }),
    "Djelatnost je objavljena",
  );
  assert.equal(
    activityTarget({ ...row, kind: "business", action: "returned", ownerSide: true }),
    "/nalog?odjeljak=djelatnosti",
  );
});

test("the two new mails name the business and the Reel", () => {
  const common = { to: "admin@example.com", url: "https://ahibizz.com/x", mailId: "m" };
  const waiting = noticeMailContent({
    kind: "admin-waiting",
    ...common,
    what: "review",
    business: "Ali baba",
    subject: "Odlična usluga",
  });
  assert.match(waiting.subject, /Nova recenzija: Ali baba/);
  assert.match(waiting.text, /Odlična usluga/);
  const problem = noticeMailContent({
    kind: "admin-waiting",
    ...common,
    what: "problem",
    business: null,
    subject: "Slanje emailova",
  });
  assert.equal(problem.subject, "Nešto na AhiBizzu ne radi — AhiBizz");
  assert.match(problem.text, /Šta ne radi: Slanje emailova/);
  const decided = noticeMailContent({
    kind: "reel-decided",
    ...common,
    published: false,
    title: "Zimski meni",
    business: "Ali baba",
  });
  assert.match(decided.subject, /Reel je vraćen/);
  assert.match(decided.text, /Zimski meni/);
});
