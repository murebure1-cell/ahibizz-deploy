import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import test from "node:test";
import { type ActivityRow, activityLabel, activityTarget } from "../src/lib/activity";
import { categoryPhotoKey } from "../src/lib/category-look";
import { serviceQuestion } from "../src/lib/suggestions";
import { suggestingHour, suggestionsDue } from "../src/server/suggestions";

test("suggestions and offers go out from 9 to 21 in Sarajevo, and not around džuma", () => {
  const at = (iso: string) => suggestingHour(new Date(iso));
  assert.equal(at("2026-12-16T07:59:00Z"), false, "08:59 waits");
  assert.equal(at("2026-12-16T08:00:00Z"), true, "09:00 goes");
  assert.equal(at("2026-12-16T19:59:00Z"), true, "20:59 goes");
  assert.equal(at("2026-12-16T20:00:00Z"), false, "21:00 waits");
  assert.equal(at("2026-07-15T19:00:00Z"), false, "21:00 in summer time");
  // Friday.
  assert.equal(at("2026-12-18T09:59:00Z"), true, "10:59 goes");
  assert.equal(at("2026-12-18T10:00:00Z"), false, "11:00 waits");
  assert.equal(at("2026-12-18T12:59:00Z"), false, "13:59 waits");
  assert.equal(at("2026-12-18T13:00:00Z"), true, "14:00 goes");
});

test("each suggestion has its day", () => {
  const due = (iso: string) => suggestionsDue(new Date(iso));
  assert.deepEqual(due("2026-12-14T08:00:00Z"), ["week", "saved"], "Monday 09:00");
  assert.deepEqual(due("2026-12-16T15:59:00Z"), ["saved"], "Wednesday 16:59");
  assert.deepEqual(due("2026-12-16T16:00:00Z"), ["service", "saved"], "Wednesday 17:00");
  assert.deepEqual(due("2026-12-18T09:00:00Z"), ["new", "saved"], "Friday 10:00");
  assert.deepEqual(due("2026-12-18T10:30:00Z"), [], "Friday 11:30");
  assert.deepEqual(due("2026-12-17T09:00:00Z"), ["saved"], "Thursday");
});

test("every photographed category has its own question", () => {
  const general = serviceQuestion("Nešto deseto");
  assert.equal(general, "Trebaš uslugu?");
  assert.equal(serviceQuestion("Transport i logistika"), "Tražiš transport?");
  assert.ok(existsSync(`public/images/kategorije/${categoryPhotoKey("Mesnice")}.webp`));
  assert.equal(readdirSync("public/images/kategorije").length, 23);
});

test("a suggestion leads where it can be acted on", () => {
  const id = "0b6f0a52-6f0e-4a57-9d55-2f6f3b1c9a10";
  const row: ActivityRow = {
    id,
    version: 1,
    kind: "suggestion",
    action: "service",
    subjectId: id,
    businessId: null,
    businessTitle: null,
    subjectName: null,
    personId: null,
    startsAt: null,
    timezone: null,
    ownerSide: false,
    happenedAt: "",
    unread: true,
    categoryId: id,
    categoryName: "Transport i logistika",
  };
  assert.equal(activityLabel(row), "Tražiš transport?");
  assert.equal(activityTarget(row), `/pretraga?categoryId=${id}`);
  assert.equal(activityTarget({ ...row, action: "new" }), "/pocetna");
  assert.equal(activityTarget({ ...row, action: "saved", businessId: id }), `/djelatnosti/${id}`);
  assert.equal(
    activityTarget({ ...row, action: "week", businessId: id }),
    "/nalog/analitika?dana=7",
  );
});
