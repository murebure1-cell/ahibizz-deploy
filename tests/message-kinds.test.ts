import assert from "node:assert/strict";
import test from "node:test";
import {
  type ChatMessage,
  type ChatThread,
  readChatConversation,
  readChatMessage,
  readChatThread,
} from "../src/lib/messaging";
import { voiceLevels, voiceQuery, voiceShape, voiceTime } from "../src/lib/voice";
import type { MessagingService } from "../src/server/messaging";
import { voiceMime } from "../src/server/messaging/validation";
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

const spoken: ChatMessage = {
  id: messageId,
  sequence: 1,
  body: "Glasovna poruka",
  createdAt: when,
  from: "me",
  kind: "audio",
  voice: { durationMs: 7200, levels: "0f8a" },
};

test("a voice message says how long it is and how it looks, within the limits", () => {
  assert.deepEqual(readChatMessage(spoken), spoken);
  for (const wrong of [
    { ...spoken, voice: undefined },
    { ...spoken, voice: { durationMs: 0, levels: "" } },
    { ...spoken, voice: { durationMs: 180_001, levels: "" } },
    { ...spoken, voice: { durationMs: 10, levels: "xyz" } },
    { ...spoken, voice: { durationMs: 10, levels: "0".repeat(49) } },
    { ...spoken, kind: "text" },
  ])
    assert.throws(() => readChatMessage(wrong), /invalid_chat_message/);
  // What a phone records, told by its first bytes and not by what the sender calls it.
  assert.equal(voiceMime(Buffer.from("\0\0\0\x18ftypM4A ", "latin1")), "audio/mp4");
  assert.equal(voiceMime(Buffer.from("1a45dfa3010000", "hex")), "audio/webm");
  assert.equal(voiceMime(Buffer.from("<html><body>")), null);
  assert.equal(voiceMime(new Uint8Array()), null);
});

test("the bars keep the shape of the voice whatever its length and loudness", () => {
  assert.equal(voiceLevels([]), "");
  assert.match(voiceLevels([0.1]), /^f{28}$/);
  const quiet = Array.from({ length: 280 }, (_, i) => (i < 140 ? 0.05 : 0.1));
  assert.equal(voiceLevels(quiet), "8".repeat(14) + "f".repeat(14));
  assert.equal(voiceLevels(quiet), voiceLevels(quiet.map((x) => x * 5)));
  // Silence is not raised to a voice, and a broken measure does not spoil the rest.
  assert.match(voiceLevels(Array(50).fill(0.001)), /^0{28}$/);
  assert.match(voiceLevels([Number.NaN, 0.2, Number.NEGATIVE_INFINITY]), /^[0f]{28}$/);
  assert.equal(voiceShape("0f").join(), "0,1");
  assert.equal(voiceShape("").length, 28);
  assert.deepEqual([400, 7200, 60_000, 180_000].map(voiceTime), ["0:00", "0:07", "1:00", "3:00"]);
  assert.equal(new URLSearchParams(voiceQuery(key, 190_000.4, [])).get("ms"), "180000");
});

test("a voice message is put by raw bytes and answers a byte range", async () => {
  const calls: unknown[][] = [];
  const service = {
    sendVoice: async (
      ...[, thread, bytes, input, k]: [Headers, string, Uint8Array, unknown, string]
    ) => {
      calls.push([thread, bytes.byteLength, input, k]);
      return { message: { ...spoken, secret: "never" }, created: true };
    },
    voice: async () => ({ bytes: Buffer.from([1, 2, 3, 4, 5]), mime: "audio/mp4" }),
  } as unknown as MessagingService;
  const handle = createMessagingHttpHandler({ service, baseURL });
  const put = (search: string, size = 4, headers: Record<string, string> = {}) =>
    handle(
      new Request(`${baseURL}/api/messaging/threads/${id}/audio${search}`, {
        method: "PUT",
        headers: { origin: baseURL, "content-type": "audio/mp4", ...headers },
        body: new Uint8Array(size),
      }),
    );
  const sent = await put(`?key=${key}&ms=7200&levels=0f8a`);
  assert.equal(sent.status, 201);
  assert.deepEqual(await sent.json(), { message: spoken });
  assert.deepEqual(calls, [[id, 4, { durationMs: 7200, levels: "0f8a" }, key]]);
  assert.equal((await put(`?key=${key}&ms=180001`)).status, 400);
  assert.equal((await put(`?key=1&ms=10`)).status, 400);
  assert.equal((await put(`?key=${key}&ms=10&x=1`)).status, 400);
  assert.equal((await put(`?key=${key}&ms=10`, 0)).status, 400);
  assert.equal((await put(`?key=${key}&ms=10`, 3 * 1024 * 1024 + 1)).status, 413);
  assert.equal((await put(`?key=${key}&ms=10`, 4, { origin: "https://x.invalid" })).status, 403);
  assert.equal(calls.length, 1);
  const get = (range?: string) =>
    handle(
      new Request(`${baseURL}/api/messaging/threads/${id}/audio/${messageId}`, {
        headers: range ? { range } : {},
      }),
    );
  for (const [range, status, bytes, told] of [
    [undefined, 200, [1, 2, 3, 4, 5], null],
    ["bytes=0-1", 206, [1, 2], "bytes 0-1/5"],
    ["bytes=3-", 206, [4, 5], "bytes 3-4/5"],
    ["bytes=2-99", 206, [3, 4, 5], "bytes 2-4/5"],
    // One it cannot give is answered with the whole, as the standard allows.
    ["bytes=9-", 200, [1, 2, 3, 4, 5], null],
    ["bytes=0-1,3-4", 200, [1, 2, 3, 4, 5], null],
  ] as const) {
    const got = await get(range);
    assert.equal(got.status, status, range);
    assert.equal(got.headers.get("content-range"), told);
    assert.equal(got.headers.get("content-type"), "audio/mp4");
    assert.equal(got.headers.get("cache-control"), "private, no-store");
    assert.deepEqual([...new Uint8Array(await got.arrayBuffer())], bytes);
  }
  assert.equal(
    (await handle(new Request(`${baseURL}/api/messaging/threads/${id}/audio`))).status,
    404,
  );
});
