import assert from "node:assert/strict";
import test from "node:test";
import {
  helpTicketLabel,
  helpTicketTopic,
  helpTopic,
  helpTopicIds,
  verificationTicket,
} from "../src/lib/help-center";
import {
  mayRequestVerification,
  verificationReference,
  verificationState,
  verificationSteps,
} from "../src/lib/profile-verification";
import { supportTarget } from "../src/lib/support-requests";

const key = "5a1c0000-0000-4000-8000-000000000001";

test("a verification request is a support ticket of its own kind, never a help topic", () => {
  const reference = verificationReference(key);
  assert.equal(reference, `verifikacija--${key}`);
  assert.equal(helpTicketTopic(reference), verificationTicket);
  assert.equal(helpTicketLabel(reference), "Verifikacija profila");
  assert.deepEqual(supportTarget("help", reference), { subject: "help", reference });
  // The help centre keeps its own topics: verification has no answer page and is not listed.
  assert.equal(helpTopic(verificationTicket), null);
  assert.equal((helpTopicIds as string[]).includes(verificationTicket), false);
  assert.equal(helpTicketTopic("verifikacija--nije-kljuc"), null);
  assert.equal(helpTicketLabel(`ostalo--${key}`), "Ostalo");
});

test("the state follows the mark, then the newest request, then the newest decision", () => {
  const sentAt = "2026-12-10T09:00:00.000Z";
  assert.deepEqual(verificationState({ verified: false, request: null, decision: null }), {
    kind: "none",
  });
  assert.deepEqual(
    verificationState({ verified: false, request: { sentAt, closedAt: null }, decision: null }),
    { kind: "waiting", sentAt },
  );
  // The mark wins over everything; its day is known only when the decision is recorded.
  assert.deepEqual(
    verificationState({
      verified: true,
      request: { sentAt, closedAt: null },
      decision: { verified: true, at: "2026-12-11T08:00:00.000Z", reason: "" },
    }),
    { kind: "verified", since: "2026-12-11T08:00:00.000Z" },
  );
  assert.deepEqual(verificationState({ verified: true, request: null, decision: null }), {
    kind: "verified",
    since: null,
  });
  // A request the administration closed without giving the mark.
  assert.deepEqual(
    verificationState({
      verified: false,
      request: { sentAt, closedAt: "2026-12-11T08:00:00.000Z" },
      decision: null,
    }),
    { kind: "closed", sentAt, closedAt: "2026-12-11T08:00:00.000Z" },
  );
  // The mark taken away after the request: that is what the member reads.
  assert.deepEqual(
    verificationState({
      verified: false,
      request: { sentAt, closedAt: "2026-12-11T08:00:00.000Z" },
      decision: { verified: false, at: "2026-12-12T08:00:00.000Z", reason: "Promjena vlasnika" },
    }),
    { kind: "withdrawn", at: "2026-12-12T08:00:00.000Z", reason: "Promjena vlasnika" },
  );
  // A request sent after the mark was taken away waits like any other.
  assert.deepEqual(
    verificationState({
      verified: false,
      request: { sentAt, closedAt: null },
      decision: { verified: false, at: "2026-12-01T08:00:00.000Z", reason: "Promjena vlasnika" },
    }),
    { kind: "waiting", sentAt },
  );
});

test("a new request is offered only without the mark and without a waiting request", () => {
  assert.equal(mayRequestVerification({ kind: "none" }), true);
  assert.equal(mayRequestVerification({ kind: "closed", sentAt: "a", closedAt: "b" }), true);
  assert.equal(mayRequestVerification({ kind: "withdrawn", at: "a", reason: "" }), true);
  assert.equal(mayRequestVerification({ kind: "waiting", sentAt: "a" }), false);
  assert.equal(mayRequestVerification({ kind: "verified", since: null }), false);
  assert.deepEqual(verificationSteps({ kind: "none" }), ["now", "todo", "todo"]);
  assert.deepEqual(verificationSteps({ kind: "waiting", sentAt: "a" }), ["done", "now", "todo"]);
  assert.deepEqual(verificationSteps({ kind: "verified", since: null }), ["done", "done", "done"]);
});
