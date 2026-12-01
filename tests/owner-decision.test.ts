import assert from "node:assert/strict";
import test from "node:test";
import { ownerAgendaEmpty, ownerDecisionNotice } from "../src/lib/owner-decision";

test("the owner's agenda names the answer that was saved", () => {
  assert.equal(ownerDecisionNotice("rental", "approve"), "Najam je potvrđen.");
  assert.equal(ownerDecisionNotice("rental", "decline"), "Zahtjev je odbijen.");
  assert.equal(ownerDecisionNotice("rental", "cancel"), "Najam je otkazan.");
  assert.equal(ownerDecisionNotice("stay", "approve"), "Boravak je potvrđen.");
  assert.equal(ownerDecisionNotice("stay", "decline"), "Zahtjev je odbijen.");
  assert.equal(ownerDecisionNotice("stay", "cancel"), "Boravak je otkazan.");
});

test("an empty agenda opened from the mail says so for its kind", () => {
  assert.equal(ownerAgendaEmpty("rental"), "Nema zahtjeva ni potvrđenih najmova.");
  assert.equal(ownerAgendaEmpty("stay"), "Nema zahtjeva ni potvrđenih boravaka.");
});
