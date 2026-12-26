import { ImapFlow, type MessageStructureObject } from "imapflow";
import {
  type Attachment,
  answersFrom,
  type Conversation,
  conversations,
  htmlWords,
  type Letter,
  type OpenLetter,
  type Person,
  splitQuoted,
} from "../../lib/mailbox";
import { refuse } from "../admin/http";
import { emailLogoCid } from "../mail/layout";

/**
 * The mailbox podrska@ahibizz.com on our own mail server. Letters are read where they are and
 * never copied into the database. "Riješeno" is a keyword on the letter itself, so every device
 * and the mail server's own web mail see the same mailbox.
 */
type Environment = Record<string, string | undefined>;
export function readMailboxConfiguration(env: Environment = process.env) {
  const host = env.MAILBOX_HOST?.trim() || "mail.ahibizz.com";
  const user = env.MAILBOX_USER?.trim() || "podrska@ahibizz.com";
  const password = env.MAILBOX_PASSWORD ?? "";
  if (!password) return null;
  // Only a test server on this same machine is spoken to without TLS.
  const local = host === "127.0.0.1" && env.NODE_ENV !== "production";
  const port = local ? Number(env.MAILBOX_PORT) : 993;
  return { host, port, secure: !local, auth: { user, pass: password } };
}

const done = "$AhiRijeseno";
const waits = "$AhiCeka";
// shortcut: the newest 200 letters of each folder; older ones are found by the search. Pages when
// a week brings more than that.
const newest = 200;
/** Bytes of a text and of an attachment that are read at all. */
const longest = 300_000;
const biggest = 36 * 1024 * 1024;

export async function withMailbox<T>(work: (client: ImapFlow) => Promise<T>): Promise<T> {
  const configuration = readMailboxConfiguration();
  if (!configuration) refuse(503, "MAILBOX_NOT_SET");
  const client = new ImapFlow({
    ...configuration,
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 20_000,
  });
  // Without a listener a connection that breaks would end the whole process.
  client.on("error", () => {});
  try {
    await client.connect();
  } catch (error) {
    client.close();
    if ((error as { authenticationFailed?: boolean }).authenticationFailed)
      refuse(503, "MAILBOX_SIGN_IN");
    throw error;
  }
  try {
    return await work(client);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

async function sentFolder(client: ImapFlow): Promise<string> {
  const folders = await client.list();
  const sent =
    folders.find((folder) => folder.specialUse === "\\Sent") ??
    folders.find((folder) => /^(INBOX[./])?Sent$/i.test(folder.path));
  return sent?.path ?? (await client.mailboxCreate("Sent")).path;
}

type Leaf = MessageStructureObject & { part: string; twin: boolean };
/**
 * Every part of a letter that is not a container, with the number it is fetched by. `twin`: it
 * stands in the letter beside another writing of the same words.
 */
function leaves(node: MessageStructureObject | undefined, twin = false): Leaf[] {
  if (!node) return [];
  if (node.type?.startsWith("multipart/"))
    return (node.childNodes ?? []).flatMap((child) =>
      leaves(child, twin || node.type === "multipart/alternative"),
    );
  return [{ ...node, part: node.part ?? "1", twin }];
}
/** The parts that may hold the letter's words, the likeliest first. */
function wordsParts(structure: MessageStructureObject | undefined): Leaf[] {
  const texts = leaves(structure).filter(
    (leaf) => leaf.disposition !== "attachment" && /^text\/(plain|html)$/.test(leaf.type ?? ""),
  );
  return [
    ...texts.filter(({ type }) => type === "text/plain"),
    ...texts.filter(({ type }) => type === "text/html"),
  ];
}
/** Everything that is not on the screen as the letter's words, so nothing of a letter is lost. */
export function attachmentsOf(structure: MessageStructureObject | undefined): Attachment[] {
  const words = wordsParts(structure)[0]?.part;
  return leaves(structure)
    .filter(
      (leaf) =>
        leaf.part !== words &&
        !(leaf.twin && leaf.type?.startsWith("text/")) &&
        // The logo in our own letters.
        !leaf.id?.includes(emailLogoCid),
    )
    .map((leaf) => ({
      part: leaf.part,
      name:
        (leaf.dispositionParameters?.filename ?? leaf.parameters?.name ?? "").trim() ||
        (leaf.type?.startsWith("text/") ? "nastavak maila.txt" : "prilog"),
      // Base64 is a third longer than the file.
      size: Math.round((leaf.size ?? 0) * (leaf.encoding === "base64" ? 0.73 : 1)),
    }));
}

/** A part as it was before it was encoded for the way; one that was cut short ends earlier. */
export function decoded(raw: Buffer, { encoding }: MessageStructureObject): Buffer {
  if (encoding === "base64") return Buffer.from(raw.toString("latin1"), "base64");
  if (encoding !== "quoted-printable") return raw;
  return Buffer.from(
    raw
      .toString("latin1")
      .replace(/=[ \t]*\r?\n|=[0-9A-F]?$/gi, "")
      .replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16))),
    "latin1",
  );
}
export function letterText(raw: Buffer | undefined, leaf: MessageStructureObject): string {
  if (!raw) return "";
  const bytes = decoded(raw, leaf);
  // More may follow, so half a letter at the end is left out.
  const cut = { stream: true };
  let text: string;
  try {
    text = new TextDecoder(leaf.parameters?.charset ?? "utf-8").decode(bytes, cut);
  } catch {
    text = new TextDecoder().decode(bytes, cut);
  }
  if (leaf.type === "text/html") return htmlWords(text);
  return text.replace(/\r\n?/g, "\n").trim();
}
function firstWords(raw: Buffer | undefined, leaf: MessageStructureObject | undefined) {
  const text = leaf ? letterText(raw, leaf) : "";
  return (splitQuoted(text).text || text).replace(/\s+/g, " ").trim().slice(0, 160);
}

const people = (list: { name?: string; address?: string }[] | undefined): Person[] =>
  (list ?? []).map(({ name, address = "" }) => ({ name: name?.trim() || address, email: address }));

async function folderLetters(client: ImapFlow, folder: string, q: string, uids: number[] = []) {
  const lock = await client.getMailboxLock(folder);
  const own = folder !== "INBOX";
  try {
    const count = client.mailbox ? client.mailbox.exists : 0;
    const found = new Set<string>();
    const letters = new Map<string, Letter>();
    if (!count) return { letters, found };
    const read = async (range: string | number[], uid: boolean) => {
      // The words stand in a different part of each kind of letter; one request for each kind.
      const texts = new Map<string, Map<number, MessageStructureObject>>();
      for await (const message of client.fetch(
        range,
        {
          uid: true,
          envelope: true,
          internalDate: true,
          flags: true,
          bodyStructure: true,
          headers: ["references"],
        },
        { uid },
      )) {
        const { envelope, flags } = message;
        // The server also reports, in between, flags another connection has just changed.
        if (!envelope) continue;
        const id = `${own ? "s" : "i"}${message.uid}`;
        const leaf = wordsParts(message.bodyStructure)[0];
        if (leaf) texts.set(leaf.part, (texts.get(leaf.part) ?? new Map()).set(message.uid, leaf));
        const from = people(envelope.from)[0] ?? { name: "Nepoznat pošiljalac", email: "" };
        const headers = message.headers?.toString("latin1") ?? "";
        letters.set(id, {
          id,
          own,
          from,
          to: [...people(envelope.to), ...people(envelope.cc)],
          replyTo: people(envelope.replyTo)[0]?.email || from.email,
          subject: envelope.subject?.trim() || "Bez naslova",
          // When our server got it: the date in a letter is whatever its writer says.
          at: new Date(message.internalDate ?? 0).toISOString(),
          seen: own || Boolean(flags?.has("\\Seen")),
          mark: flags?.has(waits) ? "waits" : flags?.has(done) ? "done" : null,
          words: "",
          messageId: envelope.messageId ?? "",
          references: [
            ...new Set(
              `${headers.replace(/^references:/i, "")} ${envelope.inReplyTo ?? ""}`.match(
                /<[^<>\s]+>/g,
              ) ?? [],
            ),
          ],
        });
      }
      for (const [part, leaves] of texts)
        for await (const { uid: id, bodyParts } of client.fetch(
          [...leaves.keys()],
          { uid: true, bodyParts: [{ key: part, start: 0, maxLength: 900 }] },
          { uid: true },
        )) {
          const letter = letters.get(`${own ? "s" : "i"}${id}`);
          const raw = bodyParts?.get(part);
          if (letter && raw) letter.words = firstWords(raw, leaves.get(id));
        }
    };
    await read(`${Math.max(1, count - newest + 1)}:*`, false);
    const older = uids.filter((uid) => !letters.has(`i${uid}`));
    if (older.length) await read(older, true);
    if (q) {
      const matches = await client.search(
        { or: [{ from: q }, { to: q }, { subject: q }, { body: q }] },
        { uid: true },
      );
      const last = (matches || []).slice(-newest);
      for (const uid of last) found.add(`${own ? "s" : "i"}${uid}`);
      const missing = last.filter((uid) => !letters.has(`${own ? "s" : "i"}${uid}`));
      if (missing.length) await read(missing, true);
    }
    return { letters, found };
  } finally {
    lock.release();
  }
}

/** `uids` are letters of Inbox wanted for certain, however old. */
async function load(q: string, uids: number[] = []): Promise<Conversation[]> {
  return withMailbox(async (client) => {
    const inbox = await folderLetters(client, "INBOX", q, uids);
    const sent = await folderLetters(client, await sentFolder(client), q);
    const all = conversations([...inbox.letters.values(), ...sent.letters.values()]);
    return q
      ? all.filter(({ letters }) =>
          letters.some(({ id }) => inbox.found.has(id) || sent.found.has(id)),
        )
      : all;
  });
}

/**
 * The whole list, kept a moment: the number in the menu is asked for on every screen. Each
 * address of the server is a bundle of its own in one process, so they share it here.
 */
const shared = globalThis as typeof globalThis & {
  __ahiMailList?: { at: number; list: Promise<Conversation[]> } | undefined;
};
export function forgetList() {
  shared.__ahiMailList = undefined;
}
export function readConversations(q = "", maxAge = 20_000): Promise<Conversation[]> {
  if (q) return load(q);
  const kept = shared.__ahiMailList;
  if (kept && Date.now() - kept.at < maxAge) return kept.list;
  const list = load("");
  const mine = { at: Date.now(), list };
  shared.__ahiMailList = mine;
  // A failed read is not kept: the next one asks again.
  list.catch(() => {
    if (shared.__ahiMailList === mine) forgetList();
  });
  return list;
}

const inFolder = (ids: readonly string[], folder: "i" | "s") =>
  ids.filter((id) => id.startsWith(folder)).map((id) => Number(id.slice(1)));

/**
 * The structure of letters, and one part of one of them. Not fetchOne: its first answer may be
 * the server's word about a flag, without what was asked for.
 */
async function structures(client: ImapFlow, uids: number[]) {
  const found = new Map<number, MessageStructureObject>();
  for await (const { uid, bodyStructure } of client.fetch(
    uids,
    { uid: true, bodyStructure: true },
    { uid: true },
  ))
    if (bodyStructure) found.set(uid, bodyStructure);
  return found;
}
async function partOf(client: ImapFlow, uid: number, part: string, maxLength: number) {
  let raw: Buffer | undefined;
  for await (const { bodyParts } of client.fetch(
    [uid],
    { uid: true, bodyParts: [{ key: part, start: 0, maxLength }] },
    { uid: true },
  ))
    raw = bodyParts?.get(part) ?? raw;
  return raw;
}

/** The letters of one conversation, whole; those received are read from now on. */
export async function openLetters(ids: readonly string[]): Promise<OpenLetter[]> {
  const letters = await withMailbox(async (client) => {
    const read: OpenLetter[] = [];
    for (const folder of ["i", "s"] as const) {
      const uids = inFolder(ids, folder);
      if (!uids.length) continue;
      const lock = await client.getMailboxLock(folder === "i" ? "INBOX" : await sentFolder(client));
      try {
        for (const [uid, structure] of await structures(client, uids)) {
          let text = "";
          // Some programs send an empty plain text beside the real one.
          for (const leaf of wordsParts(structure).slice(0, 3))
            text ||= letterText(await partOf(client, uid, leaf.part, longest), leaf);
          // Our own letters end with the foot every AhiBizz mail has.
          if (folder === "s") text = text.replace(/\n\nAhiBizz podrška · [\s\S]*$/, "");
          read.push({ id: `${folder}${uid}`, text, attachments: attachmentsOf(structure) });
        }
        if (folder === "i") await client.messageFlagsAdd(uids, ["\\Seen"], { uid: true });
      } finally {
        lock.release();
      }
    }
    return read;
  });
  forgetList();
  if (!letters.length) refuse(404, "NOT_FOUND");
  return letters;
}

export async function markLetters(ids: readonly string[], waiting: boolean): Promise<void> {
  const uids = inFolder(ids, "i");
  if (!uids.length) refuse(400, "INVALID_INPUT");
  await withMailbox(async (client) => {
    const lock = await client.getMailboxLock("INBOX");
    try {
      await client.messageFlagsRemove(uids, [waiting ? done : waits], { uid: true });
      // "Waits" stands on the last one alone, so an answer to it settles the conversation.
      await client.messageFlagsAdd(waiting ? uids.slice(-1) : uids, [waiting ? waits : done], {
        uid: true,
      });
    } finally {
      lock.release();
    }
  });
  forgetList();
}

export async function readAttachment(id: string, part: string) {
  return withMailbox(async (client) => {
    const lock = await client.getMailboxLock(
      id.startsWith("i") ? "INBOX" : await sentFolder(client),
    );
    try {
      const uid = Number(id.slice(1));
      const structure = (await structures(client, [uid])).get(uid);
      const attachment = attachmentsOf(structure).find((one) => one.part === part);
      const leaf = leaves(structure).find((one) => one.part === part);
      if (!attachment || !leaf) refuse(404, "NOT_FOUND");
      if ((leaf.size ?? 0) > biggest) refuse(413, "ATTACHMENT_TOO_LARGE");
      const raw = await partOf(client, uid, part, biggest);
      if (!raw) refuse(404, "NOT_FOUND");
      return { name: attachment.name, bytes: decoded(raw, leaf) };
    } finally {
      lock.release();
    }
  });
}

/** What was sent is put into Sent, and what it answers is settled. */
export async function keepSent(raw: Buffer, answers: readonly string[]): Promise<void> {
  await withMailbox(async (client) => {
    await client.append(await sentFolder(client), raw, ["\\Seen"]);
    const uids = inFolder(answers, "i");
    if (!uids.length) return;
    const lock = await client.getMailboxLock("INBOX");
    try {
      await client.messageFlagsRemove(uids, [waits], { uid: true });
      await client.messageFlagsAdd(uids, ["\\Answered"], { uid: true });
    } finally {
      lock.release();
    }
  });
  forgetList();
}

/** What an answer to this letter needs: where it goes, from which address, and its thread. */
export async function conversationOf(id: string) {
  const holds = ({ letters }: Conversation) => letters.some((letter) => letter.id === id);
  const conversation =
    (await readConversations()).find(holds) ?? (await load("", inFolder([id], "i"))).find(holds);
  const letter = conversation?.letters.find((one) => one.id === id);
  if (!conversation || !letter) refuse(404, "LETTER_NOT_FOUND");
  return {
    from: answersFrom(conversation.address),
    to: letter.replyTo,
    messageId: letter.messageId,
    references: letter.references,
    ids: conversation.letters.filter(({ own }) => !own).map((one) => one.id),
  };
}
