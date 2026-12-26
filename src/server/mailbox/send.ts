import path from "node:path";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { isUuid, mailLimits, supportAddress } from "../../lib/mailbox";
import { refuse } from "../admin/http";
import { readAuthConfiguration } from "../auth";
import type { AccountService } from "../auth/accounts";
import { emailLogoCid, renderAhiEmail } from "../mail/layout";
import { recordFault, unavailableCause } from "../system-log";
import { settleDraft, takeDraft } from "./drafts";
import { conversationOf, keepSent } from "./imap";

type File = { name: string; type: string; bytes: Buffer };

/** The draft's id and the files; the words are in the draft, saved before. */
export async function readSendForm(request: Request): Promise<{ draftId: string; files: File[] }> {
  // The form around the files is small; the count is checked again on the files themselves.
  if (Number(request.headers.get("content-length") ?? Number.NaN) > mailLimits.bytes + 20_000)
    refuse(413, "FILES_TOO_LARGE");
  const form = await request.formData().catch(() => refuse(400, "INVALID_REQUEST"));
  const draftId = form.get("draft");
  const given = form.getAll("file");
  if (!isUuid(draftId) || given.length > mailLimits.files) refuse(400, "INVALID_REQUEST");
  const files: File[] = [];
  let size = 0;
  for (const file of given) {
    if (typeof file === "string") refuse(400, "INVALID_REQUEST");
    size += file.size;
    if (size > mailLimits.bytes) refuse(413, "FILES_TOO_LARGE");
    files.push({
      name:
        file.name
          .replace(/[\p{Cc}/\\]/gu, "")
          .slice(-120)
          .toWellFormed() || "prilog",
      type: /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : "application/octet-stream",
      bytes: Buffer.from(await file.arrayBuffer()),
    });
  }
  return { draftId, files };
}

export type Reply = {
  from: string;
  to: string;
  messageId: string;
  references: string[];
  ids: string[];
};
/** The letter as it goes out, whole, so the very same one is kept in Sent. */
export async function composeLetter(
  letter: { id: string; to: string; subject: string; body: string },
  files: readonly File[],
  reply: Reply | null,
  siteURL: string,
): Promise<{ raw: Buffer; from: string }> {
  const from = reply?.from ?? supportAddress;
  const [intro = "", ...paragraphs] = letter.body.split(/\n{2,}/);
  const content = renderAhiEmail({
    subject: letter.subject,
    // An answer goes on with a conversation; only a new letter opens with its own heading.
    title: reply ? undefined : letter.subject,
    intro,
    paragraphs,
    url: siteURL,
  });
  const raw = await new MailComposer({
    from: { name: "AhiBizz podrška", address: from },
    to: { name: "", address: letter.to },
    messageId: `<posta-${letter.id}@ahibizz.com>`,
    ...(reply?.messageId
      ? { inReplyTo: reply.messageId, references: [...reply.references, reply.messageId] }
      : {}),
    ...content,
    attachments: [
      {
        filename: "ahibizz.png",
        path: path.join(process.cwd(), "public", "brand", "email-wordmark.png"),
        cid: emailLogoCid,
        contentType: "image/png",
        contentDisposition: "inline",
      },
      ...files.map((file) => ({
        filename: file.name,
        contentType: file.type,
        content: file.bytes,
      })),
    ],
  })
    .compile()
    .build();
  return { raw, from };
}

/**
 * The connection broke without a word from the server: the letter may have gone all the same, and
 * whoever sends it again must know that.
 */
export function maySent(error: { code?: string; originalCode?: string; responseCode?: number }) {
  return (
    !error.responseCode &&
    /^(ETIMEDOUT|ECONNECTION|ESOCKET)$/.test(error.code ?? "") &&
    !/^(ECONNREFUSED|ENOTFOUND)$/.test(error.originalCode ?? "")
  );
}

/** Sends one draft, once. True when a copy also stands in Sent. */
export async function sendDraft(
  service: AccountService,
  headers: Headers,
  draftId: string,
  files: readonly File[],
): Promise<{ kept: boolean }> {
  const configuration = readAuthConfiguration() ?? refuse(503, "ACCOUNT_UNAVAILABLE");
  const draft = await service.adminWrite(headers, (client) => takeDraft(client, draftId));
  const settle = (sent: boolean) =>
    service.adminWrite(headers, (client) => settleDraft(client, draftId, sent));
  let letter: { raw: Buffer; from: string };
  let reply: Reply | null;
  try {
    reply = draft.answers ? await conversationOf(draft.answers) : null;
    letter = await composeLetter(draft, files, reply, configuration.baseURL);
    const { host, port, secure, user, password } = configuration.smtp;
    const transport = nodemailer.createTransport({
      host,
      port,
      secure,
      requireTLS: !secure,
      auth: { user, pass: password },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 60_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    try {
      await transport
        .sendMail({ envelope: { from: letter.from, to: draft.to }, raw: letter.raw })
        .catch((error) => {
          if (!maySent(error)) throw error;
          recordFault("server", "Mailbox sending", unavailableCause(error));
          refuse(502, "SEND_UNCERTAIN");
        });
    } finally {
      transport.close();
    }
  } catch (error) {
    await settle(false);
    throw error;
  }
  // It has gone: nothing after this may call it unsent, or it would be sent again.
  const after = async (work: () => Promise<unknown>) => {
    try {
      await work();
      return true;
    } catch (error) {
      recordFault("server", "Mailbox after sending", unavailableCause(error));
      return false;
    }
  };
  await after(() => settle(true));
  return { kept: await after(() => keepSent(letter.raw, reply?.ids ?? [])) };
}
