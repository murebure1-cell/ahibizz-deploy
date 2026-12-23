import assert from "node:assert/strict";
import test from "node:test";
import {
  fillTemplate,
  messageTemplateIds,
  messageTemplates,
  templateFields,
} from "../src/lib/admin-messages";
import {
  createAdminMessageHandler,
  readAdminMessageInput,
  sendKey,
} from "../src/server/admin-message";
import { AccountAccessError } from "../src/server/auth/accounts";

test("prepared messages name no payment, price or badge and speak with ti", () => {
  for (const id of messageTemplateIds) {
    const { title, body } = messageTemplates[id];
    const text = `${title} ${body}`.toLocaleLowerCase("bs");
    for (const word of [
      "uplat",
      "rata",
      "rate ",
      "naplat",
      " km",
      "km/",
      "halal",
      "verifik",
      "provjeren",
      "plati",
      "cijen",
      "€",
    ])
      assert.equal(text.includes(word), false, `${id}: ${word}`);
    // Formal "Vi" and its forms are not used, and nothing is gendered by -la/-ao endings.
    assert.doesNotMatch(` ${body} `, /\s(Vi|Vas|Vam|Vaš|Vaša|Vaše)\s/);
    assert.doesNotMatch(body, /\b\w+(la|ao) si\b/i);
  }
});

test("a template is filled only with every value it names", () => {
  assert.deepEqual(templateFields("najposjeceniji"), ["kategorija", "grad"]);
  assert.equal(
    fillTemplate("najposjeceniji", { kategorija: "Auto", grad: "Zenica" }),
    "Trenutno si najposjećeniji profil u kategoriji Auto u gradu Zenica. Ljudi te traže, samo nastavi.",
  );
  assert.equal(fillTemplate("termini", { n: "38" }), "Ove sedmice imaš najviše termina: 38.");
  assert.equal(fillTemplate("rast", { p: "41" }), "Pregledi su ti porasli 41 % za 30 dana.");
  assert.equal(fillTemplate("mapa", {}), messageTemplates.mapa.body);
  assert.throws(() => fillTemplate("najposjeceniji", { kategorija: "Auto" }), /grad/);
  assert.throws(() => fillTemplate("isticanje", { datum: "  " }), /datum/);
});

test("a send key is a stable, valid UUID apart from the request id", () => {
  const request = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
  const key = sendKey(request);
  assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(key, sendKey(request.toUpperCase()));
  assert.notEqual(key, request);
  assert.notEqual(key, sendKey("2b4e28ba-2fa1-41d2-883f-0016d3cca427"));
});

test("a message request has exactly one recipient, a text and a request id", () => {
  const valid = {
    businessId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427",
    body: "  Trenutno si najposjećeniji profil. ",
    requestId: "2b4e28ba-2fa1-41d2-883f-0016d3cca427",
  };
  const { businessId, requestId } = valid;
  assert.deepEqual(readAdminMessageInput(valid), {
    target: { kind: "business", targetId: businessId },
    body: "Trenutno si najposjećeniji profil.",
    requestId,
  });
  // A member who has no business yet is written to as a person; one of the two, never both.
  const person = { memberId: "user_1", body: "Treba li ti pomoć?", requestId };
  assert.deepEqual(readAdminMessageInput(person), {
    target: { kind: "person", targetId: "user_1" },
    body: person.body,
    requestId,
  });
  assert.equal(readAdminMessageInput({ ...person, businessId }), null);
  assert.equal(readAdminMessageInput({ ...person, memberId: "../nalog" }), null);
  assert.equal(readAdminMessageInput({ ...valid, extra: true }), null);
  assert.equal(readAdminMessageInput({ ...valid, body: "" }), null);
  assert.equal(readAdminMessageInput({ ...valid, body: "x".repeat(2001) }), null);
  assert.equal(readAdminMessageInput({ ...valid, businessId: "nije-id" }), null);
  assert.equal(readAdminMessageInput({ ...valid, requestId: 7 }), null);
  assert.equal(readAdminMessageInput([valid]), null);
});

const base = "https://fixture.invalid";
function post(body: unknown, origin = base) {
  return new Request(`${base}/api/admin/messages`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
const input = {
  businessId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427",
  body: "Kupci te ne mogu naći na mapi. Dodaj tačku, treba ti minuta.",
  requestId: "2b4e28ba-2fa1-41d2-883f-0016d3cca427",
};

test("only an owner may send, only to a published business, and nothing is written before", async () => {
  const calls: string[] = [];
  const messaging = {
    async open() {
      calls.push("open");
      return { threadId: "t", messageId: null, sequence: null };
    },
    async send() {
      calls.push("send");
      return { threadId: "t", messageId: "m", sequence: 1 };
    },
  } as never;
  const refusing = (code: string, status: number) =>
    createAdminMessageHandler({
      accounts: {
        async adminMessageTarget() {
          throw new AccountAccessError(status, code);
        },
      },
      messaging,
      baseURL: base,
    });
  const member = await refusing("OWNER_REQUIRED", 403)(post(input));
  assert.equal(member.status, 403);
  assert.deepEqual(await member.json(), { code: "OWNER_REQUIRED" });
  const draft = await refusing("BUSINESS_NOT_PUBLISHED", 409)(post(input));
  assert.equal(draft.status, 409);
  assert.deepEqual(calls, []);

  const allowed = createAdminMessageHandler({
    accounts: { adminMessageTarget: async () => {} },
    messaging,
    baseURL: base,
  });
  const foreign = await allowed(post(input, "https://evil.invalid"));
  assert.equal(foreign.status, 403);
  const malformed = await allowed(post({ ...input, body: "" }));
  assert.equal(malformed.status, 400);
  assert.deepEqual(calls, []);
  const sent = await allowed(post(input));
  assert.equal(sent.status, 200);
  assert.deepEqual(await sent.json(), { threadId: "t", messageId: "m" });
  assert.deepEqual(calls, ["open", "send"]);
  const listed = await allowed(new Request(`${base}/api/admin/messages`, { method: "GET" }));
  assert.equal(listed.status, 404);
});
