import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import { emailContent, type ModerationEmail } from "../src/server/auth/mail";
import { mailExamples } from "../src/server/mail/examples";
import { deliverNextModerationMail } from "../src/server/moderation/mail";

const origin = "https://ahibizz.example";
const mailId = "00000000-0000-4000-8000-000000000009";
const recipient = "vlasnik@example.invalid";

test("each moderation kind renders its subject, title and button", () => {
  const warning = emailContent({
    kind: "warning",
    to: recipient,
    url: `${origin}/nalog?odjeljak=djelatnosti`,
    mailId,
    business: "Pekara Primjer",
    sequence: 2,
    rule: "Standard za meso",
    finding: "Meso bez oznake porijekla.",
    checkedOn: "2026-12-03",
  });
  assert.equal(warning.subject, "Opomena za Pekara Primjer — AhiBizz");
  assert.ok(warning.html.includes("Opomena 2 od 3"));
  assert.ok(warning.text.includes("Standard za meso"));
  assert.ok(warning.text.includes("Meso bez oznake porijekla."));
  assert.ok(warning.text.includes("Utvrđeno nenajavljenom provjerom 03. 12. 2026."));
  assert.ok(warning.text.includes("Treća opomena suspenduje ovu djelatnost."));
  assert.ok(warning.html.includes("Moje djelatnosti"));
  assert.ok(warning.text.includes(`${origin}/nalog?odjeljak=djelatnosti`));

  const suspension = emailContent({
    kind: "business-suspension",
    to: recipient,
    url: `${origin}/nalog?odjeljak=djelatnosti`,
    mailId,
    business: "Pekara Primjer",
    rule: "Islamski principi",
    finding: "Ponavljani prekršaj.",
  });
  assert.equal(suspension.subject, "Djelatnost Pekara Primjer je suspendovana — AhiBizz");
  assert.ok(suspension.text.includes("Treća opomena: Islamski principi. Ponavljani prekršaj."));
  assert.ok(suspension.text.includes("Nalog i ostale djelatnosti ostaju."));

  const account = emailContent({
    kind: "account-suspension",
    to: recipient,
    url: `${origin}/`,
    mailId,
    reason: "Prekršaji su se nastavili.",
  });
  assert.equal(account.subject, "Nalog je suspendovan — AhiBizz");
  assert.ok(account.text.includes("Razlog: Prekršaji su se nastavili."));
  // No sign-in is possible, so there is no button.
  assert.ok(!account.html.includes("Prijavi se"));

  const task = emailContent({
    kind: "inspection-task",
    to: "inspektor@example.invalid",
    url: `${origin}/inspekcija/${mailId}`,
    mailId,
    business: "Pekara Primjer",
    city: "Tuzla",
    rule: "Zabranjeno u ponudi",
  });
  assert.equal(task.subject, "Novi zadatak inspekcije — AhiBizz");
  assert.ok(task.html.includes("Nenajavljena provjera"));
  assert.ok(task.text.includes("Ne najavljuj posjetu."));
  assert.ok(task.text.includes(`${origin}/inspekcija/${mailId}`));
});

test("the moderation examples are listed and active", () => {
  const ids = mailExamples.filter((entry) => entry.id.startsWith("moderation-"));
  assert.equal(ids.length, 7);
  for (const entry of ids) {
    assert.equal(entry.group, "Opomene i recenzije");
    assert.match(entry.render(origin).subject, /AhiBizz$/);
  }
});

/**
 * A fake pool that answers the queue's statements in order. The reporter, the report and the
 * brief are never in the rows the worker reads, so no mail can carry them.
 */
function fakePool(
  kind: ModerationEmail["kind"],
  options: { deliverable?: boolean; confirmed?: boolean } = {},
) {
  const statements: { text: string; values: unknown[] }[] = [];
  const pool = {
    async query(text: string, values: unknown[] = []) {
      statements.push({ text, values });
      if (text.includes("WITH candidate"))
        return {
          rows: [
            {
              id: mailId,
              kind,
              warning_id: kind === "warning" || kind === "business-suspension" ? mailId : null,
              inspection_id: kind === "inspection-task" ? mailId : null,
              account_suspension_id: kind === "account-suspension" ? mailId : null,
              review_id: kind.startsWith("review-") ? mailId : null,
              email: "secret.person@example.invalid",
              deliverable: options.deliverable ?? true,
            },
          ],
        };
      if (text.includes("FROM business_warning w"))
        return {
          rows: [
            {
              sequence: 1,
              rule: "meat_standard",
              finding: "Meso bez oznake.",
              title: "Pekara",
              checked: null,
            },
          ],
        };
      if (text.includes("FROM inspection i"))
        return { rows: [{ rule: "other", status: "assigned", title: "Pekara", city: "Tuzla" }] };
      if (text.includes("guest_confirmed_at IS NOT NULL AS confirmed"))
        return { rows: [{ title: "Salon", confirmed: options.confirmed ?? false }] };
      if (text.includes("action = 'hide'"))
        return { rows: [{ title: "Salon", hidden: true, reason: "Posjeta nije bila moguća." }] };
      if (text.includes("FROM account_suspension"))
        return { rows: [{ reason: "Prekršaji su se nastavili." }] };
      return { rows: [], rowCount: 1 };
    },
  };
  return { pool: pool as unknown as Pool, statements };
}

test("the queue sends each kind once and backs off on failure without logging a person", async () => {
  const errors: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    errors.push(args);
  };
  try {
    for (const kind of [
      "warning",
      "business-suspension",
      "account-suspension",
      "inspection-task",
      "review-confirmation",
      "review-removed",
    ] as const) {
      const sent: ModerationEmail[] = [];
      const ok = fakePool(kind);
      assert.equal(
        await deliverNextModerationMail(ok.pool, origin, async (message) => {
          sent.push(message);
        }),
        "accepted",
      );
      assert.equal(sent[0]?.kind, kind);
      assert.equal(sent[0]?.mailId, mailId);
      assert.ok(ok.statements.at(-1)?.text.includes("accepted_at = now()"));

      const failing = fakePool(kind);
      assert.equal(
        await deliverNextModerationMail(failing.pool, origin, async () => {
          throw Object.assign(new Error("550 secret.person@example.invalid rejected"), {
            response: "secret.person@example.invalid",
          });
        }),
        "failed",
      );
      assert.ok(failing.statements.at(-1)?.text.includes("failures = failures + 1"));
      assert.ok(failing.statements.at(-1)?.text.includes("LEAST(360, power(2, failures))"));
    }
    // An erased account or one without a confirmed address is closed without sending.
    const unreachable = fakePool("warning", { deliverable: false });
    let called = false;
    assert.equal(
      await deliverNextModerationMail(unreachable.pool, origin, async () => {
        called = true;
      }),
      "skipped",
    );
    assert.equal(called, false);
    const idle = {
      query: async () => ({ rows: [] }),
    } as unknown as Pool;
    assert.equal(await deliverNextModerationMail(idle, origin, async () => {}), "idle");
  } finally {
    console.error = original;
  }
  assert.ok(!JSON.stringify(errors).includes("secret.person"));
});

test("an inspection task never carries the report, the reporter or the brief", async () => {
  const { pool, statements } = fakePool("inspection-task");
  const sent: ModerationEmail[] = [];
  await deliverNextModerationMail(pool, origin, async (message) => {
    sent.push(message);
  });
  const read = statements.find((statement) => statement.text.includes("FROM inspection i"));
  assert.ok(read);
  assert.ok(!/brief|report_id|reporter|details/.test(read.text));
  const rendered = emailContent(sent[0] as ModerationEmail);
  assert.ok(!rendered.text.includes("Provjeri"));
  assert.deepEqual(Object.keys(sent[0] as object).sort(), [
    "business",
    "city",
    "kind",
    "mailId",
    "rule",
    "to",
    "url",
  ]);
});

test("a guest's confirmation carries a fresh token only in the fragment and stores its hash", async () => {
  const { pool, statements } = fakePool("review-confirmation");
  const sent: ModerationEmail[] = [];
  assert.equal(
    await deliverNextModerationMail(pool, origin, async (message) => {
      sent.push(message);
    }),
    "accepted",
  );
  const message = sent[0];
  assert.equal(message?.kind, "review-confirmation");
  const url = new URL(message?.url ?? "");
  assert.equal(url.pathname, "/recenzija/potvrda");
  assert.equal(url.search, "");
  const token = /^#k=([A-Za-z0-9_-]{43})$/.exec(url.hash)?.[1];
  assert.ok(token);
  const stored = statements.find((statement) =>
    statement.text.includes("INSERT INTO business_review_guest_link"),
  );
  assert.ok(stored);
  assert.ok(!JSON.stringify(stored.values).includes(token as string));
  assert.match(String(stored.values[1]), /^[a-f0-9]{64}$/);
  assert.equal(stored.values[2], 72);
  const rendered = emailContent(message as ModerationEmail);
  assert.equal(rendered.subject, "Potvrdi recenziju — AhiBizz");
  assert.ok(rendered.html.includes("Objavi recenziju"));
  assert.ok(rendered.text.includes("Link vrijedi 72 sata."));
  // Already published: nothing to confirm, nothing is sent.
  const done = fakePool("review-confirmation", { confirmed: true });
  let called = false;
  assert.equal(
    await deliverNextModerationMail(done.pool, origin, async () => {
      called = true;
    }),
    "skipped",
  );
  assert.equal(called, false);
});

test("a removed review tells its author the reason", () => {
  const removed = emailContent({
    kind: "review-removed",
    to: recipient,
    url: `${origin}/`,
    mailId,
    business: "Salon Primjer",
    reason: "Na taj dan djelatnost je bila zatvorena.",
  });
  assert.equal(removed.subject, "Recenzija je uklonjena — AhiBizz");
  assert.ok(
    removed.text.includes(
      "Tvoja recenzija za Salon Primjer je uklonjena. Razlog: Na taj dan djelatnost je bila zatvorena.",
    ),
  );
});
