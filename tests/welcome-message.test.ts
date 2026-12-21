import assert from "node:assert/strict";
import test from "node:test";
import { createDirectoryHttpHandler } from "../src/server/directory-http";
import { welcomeOwner, welcomeText } from "../src/server/welcome-message";

const id = "11111111-1111-4111-8111-111111111111";
const patch = (body: object) =>
  new Request(`https://ahibizz.test/api/directory/review/${id}`, {
    method: "PATCH",
    headers: { origin: "https://ahibizz.test", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const handler = (status: string, welcome: () => Promise<unknown>) =>
  createDirectoryHttpHandler({
    service: { moderate: async () => ({ id, title: "Primjer", status }) } as never,
    baseURL: "https://ahibizz.test",
    welcome,
  });

test("the owner is greeted when the administration publishes, not when it returns or decides changes", async () => {
  let greeted = 0;
  const greet = async () => void greeted++;
  assert.equal((await handler("published", greet)(patch({ status: "published" }))).status, 200);
  assert.equal(greeted, 1);
  await handler("draft", greet)(patch({ status: "draft" }));
  await handler("published", greet)(patch({ status: "approve-changes" }));
  assert.equal(greeted, 1);
});

test("a greeting that fails leaves the decision as it is", async () => {
  const answer = await handler("published", async () => {
    throw new Error("messaging");
  })(patch({ status: "published" }));
  assert.equal(answer.status, 200);
});

test("the same business always gets the same key, so it is greeted once", async () => {
  const keys: string[] = [];
  const messaging = {
    open: async (_: Headers, target: unknown, key: string) => {
      assert.deepEqual(target, { kind: "business", targetId: id });
      keys.push(key);
      return { threadId: "t", messageId: null, sequence: null };
    },
    send: async (_: Headers, __: string, input: unknown, key: string) => {
      assert.deepEqual(input, { body: welcomeText("Primjer") });
      keys.push(key);
      return { threadId: "t", messageId: "m", sequence: 1 };
    },
  };
  await welcomeOwner(new Headers(), { id, title: "Primjer" }, messaging as never);
  await welcomeOwner(new Headers(), { id, title: "Primjer" }, messaging as never);
  assert.equal(new Set(keys).size, 2);
  for (const key of keys)
    assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
