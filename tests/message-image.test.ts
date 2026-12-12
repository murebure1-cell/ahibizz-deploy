import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import {
  type ChatThread,
  messageImageBox,
  messageImageMaxBytes,
  messageImagePath,
  messageReceipts,
  normalizeMessageText,
  readChatConversation,
  readChatImage,
  readChatThread,
} from "../src/lib/messaging";
import {
  MessagingRequestError,
  messagingError,
  uploadMessageImage,
} from "../src/lib/messaging-client";
import { messagingCommandNeedsRecovery } from "../src/lib/messaging-command-state";
import {
  type MessagingIntent,
  MessagingRecoveryStore,
} from "../src/lib/messaging-recovery-storage";
import { isContribution } from "../src/server/community-rules";
import { MessagingAccessError, type MessagingService } from "../src/server/messaging";
import { normalizeMessageImage } from "../src/server/messaging/image";
import { sendInput } from "../src/server/messaging/validation";
import { createMessagingHttpHandler } from "../src/server/messaging-http";

const baseURL = "https://message-image-fixture.invalid",
  threadId = "11111111-1111-4111-8111-111111111111",
  imageId = "4a4a4a4a-4444-4444-8444-44444444444b",
  messageId = "33333333-3333-4333-8333-333333333333",
  key = "22222222-2222-4222-8222-222222222222",
  when = "2026-12-12T09:00:00.000Z";
const refused = (promise: Promise<unknown>, status: number, code: string) =>
  assert.rejects(
    promise,
    (error) =>
      error instanceof MessagingAccessError && error.status === status && error.code === code,
  );
const thread = (changes: Partial<ChatThread> = {}): ChatThread => ({
  id: threadId,
  kind: "person",
  inbox: "personal",
  title: "Ogledni sagovornik",
  targetId: "fixture-person",
  canSend: true,
  blockedByMe: false,
  blocked: false,
  latestSequence: 3,
  readSequence: 3,
  unreadCount: 0,
  lastMessage: { body: "Pozdrav", createdAt: when },
  ...changes,
});

test("a message picture is rewritten as WebP in its box, upright, without EXIF or the place it was taken", async () => {
  const input = await sharp({
    create: { width: 3000, height: 2000, channels: 3, background: { r: 30, g: 90, b: 60 } },
  })
    .withMetadata({
      orientation: 6,
      exif: {
        IFD0: { Artist: "synthetic-private-artist", Make: "synthetic-phone" },
        IFD3: {
          GPSLatitudeRef: "N",
          GPSLatitude: "43/1 51/1 0/1",
          GPSLongitudeRef: "E",
          GPSLongitude: "18/1 25/1 0/1",
        },
      },
    })
    .jpeg()
    .toBuffer();
  const before = await sharp(input).metadata();
  assert.ok(before.exif);
  assert.equal(before.orientation, 6);
  const picture = await normalizeMessageImage(input);
  // Orientation 6 lays the 3000 × 2000 file on its side: it is stored as it is seen, 2:3.
  assert.deepEqual([picture.width, picture.height], [800, 1200]);
  for (const [bytes, box] of [
    [picture.bytes, [messageImageBox.width, messageImageBox.height]],
    [picture.thumb, [messageImageBox.thumb, messageImageBox.thumb]],
  ] as const) {
    const after = await sharp(bytes).metadata();
    assert.equal(after.format, "webp");
    assert.ok((after.width ?? 0) <= box[0] && (after.height ?? 0) <= box[1]);
    assert.ok((after.height ?? 0) > (after.width ?? 0));
    for (const field of ["exif", "icc", "xmp", "iptc", "orientation", "comments"] as const)
      assert.equal(after[field], undefined, field);
    assert.equal(bytes.includes(Buffer.from("synthetic-private-artist")), false);
    assert.equal(bytes.includes(Buffer.from("synthetic-phone")), false);
  }
  assert.ok(picture.bytes.byteLength <= 1048576);
  assert.ok(picture.thumb.byteLength <= 262144);
  const thumb = await sharp(picture.thumb).metadata();
  assert.deepEqual([thumb.width, thumb.height], [320, 480]);
});

test("a small picture is not enlarged, and PNG and WebP are read by their bytes", async () => {
  const pixels = sharp({
    create: { width: 120, height: 80, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 0.5 } },
  });
  for (const input of [
    await pixels.clone().png().toBuffer(),
    await pixels.clone().webp().toBuffer(),
  ]) {
    const picture = await normalizeMessageImage(input);
    assert.deepEqual([picture.width, picture.height], [120, 80]);
    const thumb = await sharp(picture.thumb).metadata();
    assert.deepEqual([thumb.format, thumb.width, thumb.height], ["webp", 120, 80]);
  }
});

test("what is not one still JPEG, PNG or WebP is refused whatever it is called", async () => {
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
  );
  const gif = await sharp({
    create: { width: 10, height: 10, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .gif()
    .toBuffer();
  const png = await sharp({
    create: { width: 10, height: 10, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .png()
    .toBuffer();
  for (const input of [
    new Uint8Array(),
    Buffer.from("not a picture at all"),
    Buffer.from("<html><script>alert(1)</script></html>"),
    svg,
    gif,
    // A picture cut short, and one with the first bytes of a JPEG and nothing behind them.
    png.subarray(0, png.byteLength - 20),
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0]),
  ])
    await refused(normalizeMessageImage(input), 400, "MEDIA_INVALID");
  await refused(
    normalizeMessageImage(new Uint8Array(messageImageMaxBytes + 1)),
    413,
    "MEDIA_TOO_LARGE",
  );
  await refused(normalizeMessageImage("picture" as unknown as Uint8Array), 400, "MEDIA_INVALID");
});

test("a message may be without text only when it carries a picture", () => {
  assert.equal(normalizeMessageText("  Evo slike\r\n ", true), "Evo slike");
  assert.equal(normalizeMessageText("", true), "");
  assert.equal(normalizeMessageText(" \r\n ", true), "");
  assert.equal(normalizeMessageText("Tekst", false), "Tekst");
  for (const value of ["", "   ", null, 5, "a".repeat(2001)])
    assert.throws(() => normalizeMessageText(value, false));
  for (const value of [null, 5, "a".repeat(2001), "bad\u0000text"])
    assert.throws(() => normalizeMessageText(value, true));
  // The text of a plain message keeps the one key it always had, so the same fingerprint.
  assert.deepEqual(sendInput({ body: " Tekst " }), { body: "Tekst" });
  assert.deepEqual(sendInput({ body: "", imageId: imageId.toUpperCase() }), { body: "", imageId });
  assert.deepEqual(sendInput({ body: "Uz sliku", imageId }), { body: "Uz sliku", imageId });
  for (const input of [
    { body: "" },
    { body: "", imageId: "not-a-picture" },
    { body: "Tekst", imageId: null },
    { body: "Tekst", imageId, extra: true },
    { imageId },
  ])
    assert.throws(
      () => sendInput(input),
      (error) => error instanceof MessagingAccessError && error.status === 400,
    );
});

test("a picture is named by a closed identifier and read only by its conversation's address", () => {
  assert.deepEqual(readChatImage({ id: imageId, width: 1600, height: 1200, bytes: "never" }), {
    id: imageId,
    width: 1600,
    height: 1200,
  });
  for (const value of [
    null,
    { id: "../picture", width: 10, height: 10 },
    { id: imageId.toUpperCase(), width: 10, height: 10 },
    { id: imageId, width: 0, height: 10 },
    { id: imageId, width: 1601, height: 10 },
    { id: imageId, width: 10, height: 1201 },
    { id: imageId, width: "10", height: 10 },
  ])
    assert.throws(() => readChatImage(value));
  assert.equal(
    messageImagePath(threadId, imageId, "full"),
    `/api/messaging/threads/${threadId}/images/${imageId}`,
  );
  assert.equal(
    messageImagePath(threadId, imageId, "thumb"),
    `/api/messaging/threads/${threadId}/images/${imageId}/thumb`,
  );
  for (const [a, b] of [
    ["../x", imageId],
    [threadId, "a/b"],
    [threadId, "https://evil.invalid/x.webp"],
  ] as const)
    assert.throws(() => messageImagePath(a, b, "full"));
});

test("a conversation carries a picture's name and size, and a picture alone may have no text", () => {
  const items = [
    { id: messageId, sequence: 1, body: "", createdAt: when, from: "peer" as const },
    {
      id: "55555555-5555-4555-8555-555555555555",
      sequence: 2,
      body: "Uz sliku",
      createdAt: when,
      from: "me" as const,
    },
  ];
  const image = { id: imageId, width: 800, height: 600 };
  const view = readChatConversation({
    thread: thread({ latestSequence: 2, readSequence: 2 }),
    items: [
      { ...items[0], image: { ...image, bytes: "never", senderEmail: "never" } },
      { ...items[1], image },
    ],
    hasMore: false,
  });
  assert.deepEqual(view.items, [
    { ...items[0], image },
    { ...items[1], image },
  ]);
  // Without a picture an empty message is not a message, and a broken picture is not passed on.
  assert.throws(() =>
    readChatConversation({ thread: thread(), items: [items[0]], hasMore: false }),
  );
  assert.throws(() =>
    readChatConversation({
      thread: thread(),
      items: [{ ...items[1], image: { id: "x", width: 1, height: 1 } }],
      hasMore: false,
    }),
  );
});

test("the list says a last message is a photo, and tells the other side's reading only while I may write", () => {
  assert.deepEqual(
    readChatThread(thread({ lastMessage: { body: "", createdAt: when, image: true } })).lastMessage,
    { body: "", createdAt: when, image: true },
  );
  assert.deepEqual(
    readChatThread(thread({ lastMessage: { body: "Uz sliku", createdAt: when, image: true } }))
      .lastMessage,
    { body: "Uz sliku", createdAt: when, image: true },
  );
  assert.equal(readChatThread(thread({ peerReadSequence: 2 })).peerReadSequence, 2);
  assert.equal(readChatThread(thread({ peerReadSequence: 0 })).peerReadSequence, 0);
  assert.equal("peerReadSequence" in readChatThread(thread()), false);
  for (const changes of [
    { lastMessage: { body: "", createdAt: when } },
    { lastMessage: { body: "", createdAt: when, image: false } },
    { lastMessage: { body: "a", createdAt: when, image: "yes" } },
    { peerReadSequence: 4 },
    { peerReadSequence: -1 },
    { peerReadSequence: "2" },
    { peerReadSequence: null },
    // A blocked or closed conversation tells nothing about the other person's reading.
    { canSend: false, blocked: true, peerReadSequence: 2 },
    { canSend: false, contact: "closed", peerReadSequence: 2 },
  ])
    assert.throws(() => readChatThread({ ...thread(), ...changes }), JSON.stringify(changes));
});

test("Pročitano stands under my last message she has seen, Poslano under my last one still unseen", () => {
  const mine = (id: string, sequence: number) => ({ id, sequence, from: "me" as const });
  const hers = (id: string, sequence: number) => ({ id, sequence, from: "peer" as const });
  const items = [mine("a", 1), hers("b", 2), mine("c", 3), mine("d", 4)];
  assert.deepEqual(messageReceipts(items, 0), { read: null, sent: "d" });
  assert.deepEqual(messageReceipts(items, 1), { read: "a", sent: "d" });
  assert.deepEqual(messageReceipts(items, 3), { read: "c", sent: "d" });
  assert.deepEqual(messageReceipts(items, 4), { read: "d", sent: null });
  assert.deepEqual(messageReceipts(items, 99), { read: "d", sent: null });
  // Her own messages never carry a mark, and neither does an empty conversation.
  assert.deepEqual(messageReceipts([hers("b", 1)], 1), { read: null, sent: null });
  assert.deepEqual(messageReceipts([], 0), { read: null, sent: null });
  // Where the server tells no reading (blocked, closed by her choice) there is no mark at all.
  assert.deepEqual(messageReceipts(items, undefined), { read: null, sent: null });
});

function httpFixture(failure?: Error) {
  const calls: { method: string; args: unknown[] }[] = [];
  const bytes = Buffer.from("RIFF-synthetic-webp");
  const service = {
    async image(...args: unknown[]) {
      calls.push({ method: "image", args });
      if (failure) throw failure;
      return { bytes, mime: "image/webp", uploader: "never-serialized" };
    },
    async attachImage(...args: unknown[]) {
      calls.push({ method: "attachImage", args });
      if (failure) throw failure;
      return { id: imageId, width: 800, height: 600, uploader: "never-serialized" };
    },
    async send(...args: unknown[]) {
      calls.push({ method: "send", args });
      return { threadId, messageId, sequence: 4 };
    },
  } as unknown as MessagingService;
  const http = createMessagingHttpHandler({ service, baseURL });
  const call = (
    method: string,
    path: string,
    init: { body?: BodyInit; headers?: Record<string, string> } = {},
  ) =>
    http(
      new Request(new URL(path, baseURL), {
        method,
        headers: { cookie: "fixture-session=only", ...init.headers },
        ...(init.body === undefined ? {} : { body: init.body }),
      }),
    );
  return { calls, call, bytes };
}

test("a picture is answered privately: never stored, never guessed, never run, never listed", async () => {
  const f = httpFixture();
  for (const [path, size] of [
    [`/api/messaging/threads/${threadId}/images/${imageId}`, "full"],
    [`/api/messaging/threads/${threadId}/images/${imageId}/thumb`, "thumb"],
    [`/api/messaging/threads/${threadId.toUpperCase()}/images/${imageId.toUpperCase()}`, "full"],
  ] as const) {
    const response = await f.call("GET", path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/webp");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("pragma"), "no-cache");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("content-security-policy"), "default-src 'none'; sandbox");
    assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/);
    assert.match(response.headers.get("x-robots-tag") ?? "", /noimageindex/);
    assert.equal(response.headers.get("cross-origin-resource-policy"), "same-origin");
    assert.equal(response.headers.get("set-cookie"), null);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), f.bytes);
    const call = f.calls.at(-1);
    assert.ok(call);
    assert.deepEqual(call.args.slice(1), [threadId, imageId, size]);
    assert.equal((call.args[0] as Headers).get("cookie"), "fixture-session=only");
  }
  // Nothing but these two addresses answers with a picture.
  for (const path of [
    `/api/messaging/threads/${threadId}/images`,
    `/api/messaging/threads/${threadId}/images/${imageId}/full`,
    `/api/messaging/threads/${threadId}/images/${imageId}/thumb/x`,
    `/api/messaging/threads/${threadId}/images/not-a-picture`,
    `/api/messaging/threads/${threadId}/messages/${imageId}`,
    `/api/messaging/images/${imageId}`,
  ])
    assert.equal((await f.call("GET", path)).status, 404, path);
  assert.equal(
    (await f.call("GET", `/api/messaging/threads/${threadId}/images/${imageId}?size=2`)).status,
    400,
  );
  assert.equal(f.calls.length, 3);
});

test("a guest and a third person get no picture and no hint that one exists", async () => {
  for (const [failure, status, code] of [
    [new MessagingAccessError(401, "AUTHENTICATION_REQUIRED"), 401, "AUTHENTICATION_REQUIRED"],
    [new MessagingAccessError(404, "MESSAGE_IMAGE_NOT_FOUND"), 404, "MESSAGE_IMAGE_NOT_FOUND"],
    [new Error("database detail that must not leak"), 503, "MESSAGING_UNAVAILABLE"],
  ] as const) {
    const f = httpFixture(failure);
    const response = await f.call(
      "GET",
      `/api/messaging/threads/${threadId}/images/${imageId}/thumb`,
    );
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
    assert.deepEqual(await response.json(), { code });
  }
});

test("an upload is one picture from this site, by its declared type and no larger than the limit", async () => {
  const f = httpFixture();
  const path = `/api/messaging/threads/${threadId}/images`;
  const picture = new Uint8Array([1, 2, 3, 4]);
  const ok = await f.call("POST", path, {
    body: picture,
    headers: { origin: baseURL, "content-type": "image/jpeg" },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.deepEqual(await ok.json(), { image: { id: imageId, width: 800, height: 600 } });
  assert.deepEqual(f.calls[0]?.args.slice(1), [threadId, picture]);
  for (const [init, status, code] of [
    [{ body: picture, headers: { "content-type": "image/png" } }, 403, "INVALID_ORIGIN"],
    [
      { body: picture, headers: { origin: "https://evil.invalid", "content-type": "image/png" } },
      403,
      "INVALID_ORIGIN",
    ],
    [
      { body: picture, headers: { origin: baseURL, "content-type": "image/gif" } },
      415,
      "INVALID_CONTENT_TYPE",
    ],
    [
      { body: picture, headers: { origin: baseURL, "content-type": "image/svg+xml" } },
      415,
      "INVALID_CONTENT_TYPE",
    ],
    [
      { body: "{}", headers: { origin: baseURL, "content-type": "application/json" } },
      415,
      "INVALID_CONTENT_TYPE",
    ],
    [{ body: picture, headers: { origin: baseURL } }, 415, "INVALID_CONTENT_TYPE"],
    [
      { body: new Uint8Array(), headers: { origin: baseURL, "content-type": "image/webp" } },
      400,
      "MEDIA_INVALID",
    ],
    [
      {
        body: new Uint8Array(messageImageMaxBytes + 1),
        headers: { origin: baseURL, "content-type": "image/webp" },
      },
      413,
      "MEDIA_TOO_LARGE",
    ],
  ] as const) {
    const response = await f.call("POST", path, init);
    assert.equal(response.status, status, code);
    assert.deepEqual(await response.json(), { code });
  }
  assert.equal(
    (
      await f.call("POST", `${path}?x=1`, {
        body: picture,
        headers: { origin: baseURL, "content-type": "image/png" },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await f.call("POST", `${path}/${imageId}`, {
        body: picture,
        headers: { origin: baseURL, "content-type": "image/png" },
      })
    ).status,
    404,
  );
  // Only the first, valid upload reached the service.
  assert.equal(f.calls.length, 1);
});

test("who may not write may not upload: the service's refusal is the answer", async () => {
  for (const [status, code] of [
    [409, "MESSAGING_BLOCKED"],
    [409, "MESSAGE_NOT_ACCEPTED"],
    [409, "CONVERSATION_UNAVAILABLE"],
    [429, "MESSAGING_RATE_LIMIT"],
    [404, "THREAD_NOT_FOUND"],
  ] as const) {
    const f = httpFixture(new MessagingAccessError(status, code));
    const response = await f.call("POST", `/api/messaging/threads/${threadId}/images`, {
      body: new Uint8Array([1]),
      headers: { origin: baseURL, "content-type": "image/jpeg" },
    });
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { code });
  }
});

test("a message is sent with the name of its picture, and without text only then", async () => {
  const f = httpFixture();
  const post = (body: unknown) =>
    f.call("POST", `/api/messaging/threads/${threadId}/messages`, {
      body: JSON.stringify(body),
      headers: { origin: baseURL, "content-type": "application/json", "idempotency-key": key },
    });
  assert.equal((await post({ body: "", imageId })).status, 200);
  assert.equal((await post({ body: "Uz sliku", imageId })).status, 200);
  assert.deepEqual(
    f.calls.map((call) => call.args[2]),
    [
      { body: "", imageId },
      { body: "Uz sliku", imageId },
    ],
  );
  for (const body of [
    { body: "" },
    { body: "   " },
    { body: "", imageId: "x" },
    { body: "", imageId: 5 },
    { body: "", imageId: null },
    { body: "Tekst", imageId, extra: 1 },
  ])
    assert.equal((await post(body)).status, 400, JSON.stringify(body));
  assert.equal(f.calls.length, 2);
});

test("the browser uploads the file itself, to this site only, and reads back nothing but its name", async (t) => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  let answer: () => Response = () =>
    Response.json({ image: { id: imageId, width: 640, height: 480, secret: "never" } });
  t.mock.method(
    globalThis,
    "fetch",
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return answer();
    },
  );
  const file = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
  assert.deepEqual(await uploadMessageImage(threadId, file, { accountId: "actor_A" }), {
    id: imageId,
    width: 640,
    height: 480,
  });
  assert.equal(calls[0]?.url, `/api/messaging/threads/${threadId}/images`);
  const init = calls[0]?.init;
  assert.equal(init?.method, "POST");
  assert.equal(init?.body, file);
  assert.equal(init?.credentials, "same-origin");
  assert.equal(init?.mode, "same-origin");
  assert.equal(init?.cache, "no-store");
  assert.equal(init?.redirect, "error");
  assert.deepEqual(init?.headers, {
    "Content-Type": "image/png",
    "X-AhiBizz-Account-ID": "actor_A",
  });
  // What cannot be a message picture never leaves the device.
  const refusedBefore = async (thread: string, blob: Blob, status: number, code: string) =>
    assert.rejects(
      uploadMessageImage(thread, blob),
      (error) =>
        error instanceof MessagingRequestError && error.status === status && error.code === code,
    );
  await refusedBefore("../x", file, 400, "MEDIA_INVALID");
  await refusedBefore(threadId, new Blob(["x"], { type: "image/gif" }), 400, "MEDIA_INVALID");
  await refusedBefore(threadId, new Blob([], { type: "image/png" }), 400, "MEDIA_INVALID");
  await refusedBefore(
    threadId,
    new Blob([new Uint8Array(messageImageMaxBytes + 1)], { type: "image/jpeg" }),
    413,
    "MEDIA_TOO_LARGE",
  );
  assert.equal(calls.length, 1);
  // A refusal keeps its code; an answer that names no picture is not taken for one.
  answer = () => Response.json({ code: "MESSAGING_BLOCKED" }, { status: 409 });
  await refusedBefore(threadId, file, 409, "MESSAGING_BLOCKED");
  answer = () => Response.json({ image: { id: "x", width: 1, height: 1 } });
  await refusedBefore(threadId, file, 502, "MESSAGING_UNAVAILABLE");
  answer = () => new Response("<html>", { status: 200 });
  await refusedBefore(threadId, file, 200, "MESSAGING_UNAVAILABLE");
});

test("a picture's refusals are told in words, and a missing picture releases the command", () => {
  for (const code of ["MEDIA_INVALID", "INVALID_CONTENT_TYPE"])
    assert.equal(
      messagingError(new MessagingRequestError(400, code)),
      "Fotografija mora biti JPEG, PNG ili WebP do 4 MB.",
    );
  assert.equal(
    messagingError(new MessagingRequestError(413, "MEDIA_TOO_LARGE")),
    "Fotografija je prevelika. Najviše 4 MB.",
  );
  const gone = new MessagingRequestError(409, "MESSAGE_IMAGE_UNAVAILABLE");
  assert.equal(messagingError(gone), "Fotografija nije poslana. Pokušaj ponovo.");
  // The server reads the same key's receipt before it looks for the picture: on a replay the
  // refusal proves that nothing was written. An acknowledged command is still checked.
  assert.equal(messagingCommandNeedsRecovery({ uncertain: true }, gone), false);
  assert.equal(messagingCommandNeedsRecovery({}, gone), false);
  assert.equal(
    messagingCommandNeedsRecovery(
      { uncertain: true, receipt: { threadId, messageId, sequence: 1 } },
      gone,
    ),
    true,
  );
});

test("an unconfirmed message with a picture keeps the picture's name, never the picture", () => {
  const values = new Map<string, string>();
  const device = {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => void values.set(name, value),
    removeItem: (name: string) => void values.delete(name),
  };
  const store = new MessagingRecoveryStore(
    () => device,
    "actor_A",
    "test",
    () => 1800000000000,
  );
  const intent: MessagingIntent = {
    action: "send",
    path: "threads/thread_A/messages",
    body: { body: "", imageId },
    key,
    threadId: "thread_A",
  };
  store.savePending(intent, "personal");
  assert.deepEqual(store.readPending()?.intent.body, { body: "", imageId });
  assert.equal([...values.values()].join("").includes("blob:"), false);
  // After the message is confirmed the draft that remains is read as for any message.
  assert.equal(store.clearSentDraft("thread_A", "personal", "", key), "");
  store.completePending(key, { threadId: "thread_A", messageId: "message_A", sequence: 1 });
  assert.equal(store.readPending(), null);
  for (const body of [
    { body: "" },
    { body: "", imageId: "x" },
    { body: "", imageId: imageId.toUpperCase() },
    { body: "", imageId: 7 },
  ])
    assert.throws(() => store.savePending({ ...intent, body }, "personal"), JSON.stringify(body));
});

test("uploading a picture is a contribution under the Play rules; reading one is not", () => {
  assert.equal(isContribution("POST", `/api/messaging/threads/${threadId}/images`), true);
  assert.equal(
    isContribution("GET", `/api/messaging/threads/${threadId}/images/${imageId}`),
    false,
  );
});

test("the picture's rules hold in the database and follow the message through erasure and export", () => {
  const migration = readFileSync("db/migrations/0096_message_images.sql", "utf8");
  // One picture per message; it never changes, and joins only its uploader's own message.
  assert.match(
    migration,
    /message_id uuid UNIQUE REFERENCES message_message\(id\) ON DELETE CASCADE/,
  );
  assert.match(migration, /CHECK \(mime='image\/webp'\)/);
  assert.match(
    migration,
    /BEFORE UPDATE OF id,thread_id,uploader_user_id,mime,width,height,bytes,thumb,created_at/,
  );
  assert.match(
    migration,
    /m\.thread_id=NEW\.thread_id AND m\.sender_user_id=NEW\.uploader_user_id/,
  );
  // A message without text needs its picture, and a redacted message loses it.
  assert.match(migration, /WHEN \(NEW\.body=''\)/);
  assert.match(
    migration,
    /AFTER UPDATE OF body ON message_message\s+FOR EACH ROW WHEN \(NEW\.body='\[Poruka obrisana\]'\)/,
  );
  const erasure = readFileSync("src/server/account-erasure.ts", "utf8");
  assert.match(erasure, /DELETE FROM message_image WHERE uploader_user_id=\$1/);
  assert.ok(
    erasure.indexOf("erase_account_content") < erasure.indexOf("DELETE FROM message_image"),
  );
  const exported = readFileSync("src/server/account-export.ts", "utf8");
  assert.match(exported, /LEFT JOIN message_image picture ON picture\.message_id=m\.id/);
  assert.match(exported, /AS "photo"/);
  // The bytes are read in one place, and only for a participant with a live session.
  const service = readFileSync("src/server/messaging/service.ts", "utf8");
  const reads = service.match(/picture\.(?:thumb|bytes)"? ?:? ?/g) ?? [];
  assert.ok(reads.length >= 2);
  assert.match(service, /reader\.id IN \(t\.left_user_id,t\.right_user_id\)/);
  assert.match(service, /JOIN message_message m ON m\.id=picture\.message_id/);
  assert.match(service, /live\."expiresAt">clock_timestamp\(\)/);
  // How far the other side has read is told only while this side may write.
  assert.match(service, /row\.canSend && typeof row\.peerReadSequence === "number"/);
});
