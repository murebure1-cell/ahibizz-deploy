import assert from "node:assert/strict";
import test from "node:test";
import {
  type ChatMessage,
  type ChatThread,
  readChatConversation,
  readChatMessage,
  readChatThread,
} from "../src/lib/messaging";
import type { MessagingService } from "../src/server/messaging";
import { createMessagingHttpHandler } from "../src/server/messaging-http";

const baseURL = "https://message-kinds-fixture.invalid",
  id = "11111111-1111-4111-8111-111111111111",
  key = "22222222-2222-4222-8222-222222222222",
  messageId = "33333333-3333-4333-8333-333333333333",
  when = "2026-12-21T13:30:00.000Z";
const picture: ChatMessage = {
  id: messageId,
  sequence: 1,
  body: "",
  createdAt: when,
  from: "me",
  kind: "image",
  image: { width: 1200, height: 900 },
};
const card: ChatMessage = {
  id: messageId,
  sequence: 1,
  body: "Termin potvrđen",
  createdAt: when,
  from: "peer",
  kind: "booking",
  booking: {
    entryId: id,
    startsAt: when,
    endsAt: "2026-12-21T14:15:00.000Z",
    timezone: "Europe/Sarajevo",
    serviceName: "Njega lica",
    status: "cancelled",
  },
};
const thread: ChatThread = {
  id,
  kind: "business",
  inbox: "personal",
  title: "Studio Sestre",
  targetId: id,
  canSend: true,
  blockedByMe: false,
  blocked: false,
  latestSequence: 1,
  readSequence: 0,
  unreadCount: 1,
  lastMessage: { body: "", createdAt: when, kind: "image" },
  image: { kind: "business", businessId: id, logoVersion: 4 },
};

test("a message is text, a picture with its size and no text, or a card with its appointment", () => {
  assert.deepEqual(readChatMessage(picture), picture);
  assert.deepEqual(readChatMessage(card), card);
  assert.deepEqual(readChatMessage({ ...card, privateNote: "never" }), card);
  // A message from before the kinds is text.
  const { kind: _kind, booking: _booking, ...plain } = card;
  assert.deepEqual(readChatMessage(plain), plain);
  for (const wrong of [
    { ...picture, body: "tekst" },
    { ...picture, image: undefined },
    { ...picture, image: { width: 0, height: 900 } },
    { ...picture, image: { width: 1601, height: 900 } },
    { ...picture, kind: "video" },
    { ...card, booking: undefined },
    { ...card, booking: { ...card.booking, status: "paid" } },
    { ...card, booking: { ...card.booking, startsAt: "sutra" } },
    { ...card, body: "" },
    { ...plain, body: "" },
    { ...plain, image: { width: 10, height: 10 } },
  ])
    assert.throws(() => readChatMessage(wrong), /invalid_chat_message|invalid_message_body/);
  assert.deepEqual(readChatConversation({ thread, items: [picture], hasMore: false }).items, [
    picture,
  ]);
});

test("a conversation names whose picture heads it, and only a picture may end it without text", () => {
  assert.deepEqual(readChatThread(thread), thread);
  const person = { kind: "person", personId: "fixture_person", photoVersion: null } as const;
  assert.deepEqual(readChatThread({ ...thread, image: person }).image, person);
  for (const image of [
    { kind: "business", businessId: id },
    { kind: "business", businessId: id, logoVersion: 0 },
    { kind: "person", personId: "../x", photoVersion: 1 },
    { kind: "group", personId: "a", photoVersion: 1 },
  ])
    assert.throws(() => readChatThread({ ...thread, image }), /invalid_chat/);
  assert.throws(
    () => readChatThread({ ...thread, lastMessage: { body: "", createdAt: when, kind: "text" } }),
    /invalid_chat_thread/,
  );
  assert.throws(
    () => readChatThread({ ...thread, lastMessage: { body: "", createdAt: when } }),
    /invalid_chat_thread/,
  );
});

test("a picture is put by raw bytes with a key, read back only as WebP, and nothing else is a route", async () => {
  const calls: unknown[][] = [];
  let created = true;
  const service = {
    sendImage: async (_headers: Headers, thread: string, bytes: Uint8Array, k: string) => {
      calls.push(["sendImage", thread, bytes.byteLength, k]);
      return { message: { ...picture, secret: "never" }, created };
    },
    image: async (_headers: Headers, thread: string, message: string) => {
      calls.push(["image", thread, message]);
      return Buffer.from([1, 2, 3]);
    },
  } as unknown as MessagingService;
  const handle = createMessagingHttpHandler({ service, baseURL });
  const put = (path: string, headers: Record<string, string> = {}) =>
    handle(
      new Request(`${baseURL}${path}`, {
        method: "PUT",
        headers: { origin: baseURL, "content-type": "image/png", ...headers },
        body: new Uint8Array([9, 9, 9, 9]),
      }),
    );
  const first = await put(`/api/messaging/threads/${id}/image?key=${key}`);
  assert.equal(first.status, 201);
  assert.deepEqual(await first.json(), { message: picture });
  created = false;
  assert.equal((await put(`/api/messaging/threads/${id}/image?key=${key}`)).status, 200);
  assert.equal((await put(`/api/messaging/threads/${id}/image`)).status, 400);
  assert.equal((await put(`/api/messaging/threads/${id}/image?key=1`)).status, 400);
  assert.equal((await put(`/api/messaging/threads/${id}/image?key=${key}&x=1`)).status, 400);
  assert.equal(
    (await put(`/api/messaging/threads/${id}/image?key=${key}`, { origin: "https://x.invalid" }))
      .status,
    403,
  );
  assert.equal(
    (await put(`/api/messaging/threads/${id}/image?key=${key}`, { "content-type": "image/gif" }))
      .status,
    415,
  );
  assert.equal((await put(`/api/messaging/threads/${id}/messages?key=${key}`)).status, 404);
  const got = await handle(
    new Request(`${baseURL}/api/messaging/threads/${id}/images/${messageId}`),
  );
  assert.equal(got.status, 200);
  assert.equal(got.headers.get("content-type"), "image/webp");
  assert.equal(got.headers.get("cache-control"), "private, no-store");
  assert.deepEqual([...new Uint8Array(await got.arrayBuffer())], [1, 2, 3]);
  assert.equal(
    (await handle(new Request(`${baseURL}/api/messaging/threads/${id}/images/${messageId}?v=1`)))
      .status,
    400,
  );
  for (const path of [`threads/${id}/image`, `threads/${id}/images`, `threads/${id}/images/x`])
    assert.equal((await handle(new Request(`${baseURL}/api/messaging/${path}`))).status, 404);
  assert.equal(
    (
      await handle(
        new Request(`${baseURL}/api/messaging/threads/${id}/images/${messageId}`, {
          method: "POST",
          headers: { origin: baseURL, "content-type": "application/json" },
          body: "{}",
        }),
      )
    ).status,
    404,
  );
  assert.deepEqual(calls, [
    ["sendImage", id, 4, key],
    ["sendImage", id, 4, key],
    ["image", id, messageId],
  ]);
});
