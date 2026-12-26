import { type Conversation, isLetterId, isUuid } from "../../lib/mailbox";
import { adminRoute, ownPageOnly, refuse, reply } from "../admin/http";
import { readBytes } from "../flat-json";
import { readContacts, readRecipient } from "./drafts";
import {
  markLetters,
  openLetters,
  readAttachment,
  readConversations,
  readMailboxConfiguration,
} from "./imap";
import { readSendForm, sendDraft } from "./send";

/**
 * The addresses of "Pošta". Each first asks who asks, in a short transaction, and only then
 * speaks with the mail server, so no connection to the database waits for it.
 */
const letterIds = (value: unknown): string[] =>
  Array.isArray(value) && value.length > 0 && value.length <= 100 && value.every(isLetterId)
    ? value
    : refuse(400, "INVALID_INPUT");

export const listMail = adminRoute(async (service, request, { url }) => {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  await service.adminRead(request.headers, async () => null);
  if (!readMailboxConfiguration()) return reply({ mail: null });
  const list = await readConversations(q);
  const contacts = await service.adminRead(request.headers, (client) =>
    readContacts(
      client,
      list.map(({ person }) => person.email),
    ),
  );
  return reply({ mail: { list, contacts } });
});

export const countMail = adminRoute(async (service, request) => {
  await service.adminRead(request.headers, async () => null);
  if (!readMailboxConfiguration()) return reply({ count: 0 });
  const list: Conversation[] = await readConversations("", 120_000);
  return reply({ count: list.filter(({ waits }) => waits).length });
});

export const openMail = adminRoute(async (service, request, { url }) => {
  await service.adminRead(request.headers, async () => null);
  const ids = letterIds((url.searchParams.get("poruke") ?? "").split(","));
  return reply({ letters: await openLetters(ids) });
});

export const markMail = adminRoute(async (service, request) => {
  ownPageOnly(request);
  await service.adminRead(request.headers, async () => null);
  const bytes = await readBytes(request, 4096, () => refuse(413, "REQUEST_TOO_LARGE"));
  let body: { letters?: unknown; waits?: unknown };
  try {
    body = JSON.parse(new TextDecoder().decode(bytes)) ?? {};
  } catch {
    refuse(400, "INVALID_REQUEST");
  }
  if (typeof body.waits !== "boolean") refuse(400, "INVALID_INPUT");
  await markLetters(letterIds(body.letters), body.waits);
  return reply({ ok: true });
});

/** A plain link downloads it. It is never shown in our own page: a stranger wrote it. */
export const downloadAttachment = adminRoute(async (service, request, { url }) => {
  await service.adminRead(request.headers, async () => null, false);
  const id = url.searchParams.get("poruka");
  const part = url.searchParams.get("dio") ?? "";
  if (!isLetterId(id) || !/^\d{1,3}(\.\d{1,3}){0,9}$/.test(part)) refuse(400, "INVALID_INPUT");
  const { name, bytes } = await readAttachment(id, part);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
        name
          .replace(/[\p{Cc}/\\]/gu, "")
          .slice(-120)
          .toWellFormed(),
      ).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

export const sendMail = adminRoute(async (service, request) => {
  ownPageOnly(request);
  await service.adminRead(request.headers, async () => null);
  const { draftId, files } = await readSendForm(request);
  if (!isUuid(draftId)) refuse(400, "INVALID_REQUEST");
  return reply(await sendDraft(service, request.headers, draftId, files));
});

/** The member a new letter is for, by the account's id; an e-mail address never stands in a link. */
export const readMailRecipient = adminRoute(async (service, request, { url }) => {
  const member = url.searchParams.get("clan") ?? "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(member)) refuse(400, "INVALID_INPUT");
  return reply({
    recipient: await service.adminRead(request.headers, (client) => readRecipient(client, member)),
  });
});
