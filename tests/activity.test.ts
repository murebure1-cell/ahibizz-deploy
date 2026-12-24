import assert from "node:assert/strict";
import test from "node:test";
import { type ActivityRow, activityLabel, activityTarget } from "../src/lib/activity";

const subjectId = "11111111-1111-4111-8111-111111111111";
const businessId = "22222222-2222-4222-8222-222222222222";
const event: ActivityRow = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  version: 1,
  kind: "service",
  action: "request",
  subjectId,
  businessId,
  businessTitle: "Fixture",
  subjectName: "Usluga",
  personId: null,
  startsAt: "2030-01-01T23:30:00.000Z",
  timezone: "Europe/Sarajevo",
  ownerSide: true,
  happenedAt: "2029-12-01T10:00:00.000Z",
  unread: true,
};

test("activity links select the right kind of calendar and preserve the booking day in its timezone", () => {
  assert.equal(activityLabel(event), "Novi zahtjev za termin");
  assert.equal(
    activityTarget(event),
    `/nalog?odjeljak=djelatnosti&kalendar=service&djelatnost=${businessId}&dan=2030-01-02`,
  );
  assert.equal(
    activityTarget({ ...event, kind: "rental" }),
    `/nalog?odjeljak=djelatnosti&kalendar=rental&djelatnost=${businessId}`,
  );
  assert.equal(
    activityTarget({ ...event, ownerSide: false, action: "cancel" }),
    "/nalog?odjeljak=termini&prikaz=historija",
  );
  assert.equal(activityTarget({ ...event, subjectId: "//invalid.test" }), "/nalog/obavijesti");
});

test("a friend request and its acceptance are named and open the friends screen", () => {
  const request = {
    ...event,
    kind: "connection",
    action: "request",
    businessId: null,
    businessTitle: null,
    subjectName: null,
    ownerSide: false,
  } as const;
  assert.equal(activityLabel(request), "Novi zahtjev za prijateljstvo");
  assert.equal(
    activityLabel({ ...request, action: "accept" }),
    "Zahtjev za prijateljstvo je prihvaćen",
  );
  assert.equal(activityTarget(request), "/nalog?odjeljak=prijatelji");
  assert.equal(activityTarget({ ...request, action: "accept" }), "/nalog?odjeljak=prijatelji");
});

test("messages and moderation link to the recorded conversation or Reel", () => {
  assert.equal(
    activityTarget({ ...event, kind: "message", action: "message", personId: "receiver_A" }),
    "/nalog?odjeljak=poruke&osoba=receiver_A",
  );
  assert.equal(
    activityTarget({ ...event, kind: "message", action: "message" }),
    `/nalog?odjeljak=poruke&razgovor=${subjectId}`,
  );
  assert.equal(
    activityTarget({ ...event, kind: "reel", action: "published" }),
    `/reels/${subjectId}`,
  );
  assert.equal(
    activityTarget({ ...event, kind: "reel", action: "rejected" }),
    `/nalog/reels?djelatnost=${businessId}#reel-${subjectId}`,
  );
});

test("every kind and action has a title and a whole sentence of its own, in each language", async () => {
  const { activityGroups, activityText } = await import("../src/lib/activity");
  const { translator } = await import("../src/lib/i18n/translate-catalog");
  const { locales } = await import("../src/lib/i18n/locales");
  const booking = ["request", "approve", "decline", "cancel", "complete"];
  // The check constraint of migration 0119, kind by kind.
  const actions: Record<ActivityRow["kind"], string[]> = {
    message: ["message"],
    service: [...booking, "reschedule", "propose", "reminder"],
    rental: booking,
    stay: booking,
    reel: ["published", "rejected"],
    connection: ["request", "accept"],
    social_post: ["waiting"],
    offer: ["published"],
    admin: ["business", "changes", "reel", "review"],
    business: ["published", "returned"],
    job: ["applied", "answered", "declined", "hidden"],
    partnership: ["request", "confirm", "hidden"],
    badge: ["earned"],
    review: ["reply"],
    support: ["reply"],
    suggestion: ["new", "service", "saved", "week"],
  };
  const fallback = "Promjena termina";
  for (const [kind, list] of Object.entries(actions))
    for (const action of list)
      for (const locale of locales) {
        const t = translator(locale);
        for (const row of [
          { ...event, kind, action, personName: "Amra", preview: "Selam" },
          // A suggestion with all it can say.
          {
            ...event,
            kind,
            action,
            city: "Tuzla",
            categoryId: event.id,
            categoryName: "Transport i logistika",
            amount: 4,
            calls: 2,
            endsOn: "2026-12-27",
          },
          // A row that joins nothing still says a sentence.
          { ...event, kind, action, businessTitle: null, subjectName: null, startsAt: null },
        ] as ActivityRow[]) {
          const label = activityLabel(row),
            text = activityText(row, t, locale);
          assert.notEqual(label, fallback, `${kind}/${action}`);
          assert.notEqual(t(label), locale === "bs" ? "" : label, `${kind}/${action} ${locale}`);
          assert.match(text, /\S[.!?]$/u, `${kind}/${action} ${locale}: ${text}`);
          assert.notEqual(text, t(label), `${kind}/${action} ${locale}`);
          assert.doesNotMatch(text, /\{|\bnull\b|undefined/, `${kind}/${action} ${locale}`);
        }
      }
  const t = translator("bs");
  const member = { ...event, ownerSide: false, businessTitle: "Studio Sestre" };
  assert.equal(
    activityText({ ...member, action: "approve", startsAt: "2026-12-21T13:30:00.000Z" }, t),
    "Studio Sestre: ponedjeljak 21. 12. u 14:30.",
  );
  assert.equal(
    activityText({ ...member, action: "reminder", startsAt: "2026-12-21T09:00:00.000Z" }, t),
    "Sutra u 10:00 imaš termin: Studio Sestre.",
  );
  assert.equal(activityLabel({ kind: "service", action: "reminder" }), "Podsjetnik");
  const reply = { ...member, kind: "review", action: "reply", subjectName: null } as const;
  assert.equal(activityLabel(reply), "Odgovor na recenziju");
  assert.equal(activityText(reply, t), "Studio Sestre ti je odgovorio na recenziju.");
  assert.equal(activityTarget(reply), `/djelatnosti/${businessId}`);
  assert.equal(
    activityText(reply, translator("en"), "en"),
    "Studio Sestre replied to your review.",
  );
  const given = {
    ...event,
    ownerSide: true,
    kind: "review",
    action: "review",
    businessTitle: "Studio Sestre",
    subjectName: "5",
  } as const;
  assert.equal(activityLabel(given), "Nova recenzija");
  assert.equal(activityText(given, t), "Studio Sestre je dobila ocjenu 5 od 5.");
  const message = { ...member, kind: "message", action: "message" } as const;
  assert.equal(
    activityText({ ...message, preview: "Auto je spreman, možete doći." }, t),
    "Studio Sestre: Auto je spreman, možete doći.",
  );
  assert.equal(
    activityText({ ...message, personName: "Amra", preview: "" }, translator("de"), "de"),
    "Amra: Bild.",
  );
  assert.equal(activityText({ ...message, businessTitle: null }, t), "Stigla ti je nova poruka.");
  assert.equal(
    activityText(
      { ...member, kind: "offer", action: "published", subjectName: "−20% na kolače" },
      t,
    ),
    "Studio Sestre: −20% na kolače.",
  );
  assert.deepEqual(activityGroups, {
    bookings: ["service", "rental", "stay"],
    offers: ["offer"],
    messages: ["message"],
  });
});
