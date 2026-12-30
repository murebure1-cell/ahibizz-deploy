/**
 * "Pošta" in the administration: the mailbox podrska@ahibizz.com, read over IMAP and answered from
 * our own address (drawings approved on 2026-12-26). The letters stay in the mailbox; only drafts
 * and templates are ours (migration 0141).
 */
export const mailboxPath = "/administracija/posta";

export const mailParts = {
  primljeno: "Primljeno",
  poslano: "Poslano",
  nacrti: "Nacrti",
  sabloni: "Šabloni",
} as const;
export type MailPart = keyof typeof mailParts;

/** What is open, all of it in the address, so Back works as on any page. */
export type MailView = {
  part: MailPart;
  /** One letter of the open conversation. */
  mail: string | null;
  /** A new letter: "1", or the draft it goes on from. */
  fresh: string | null;
  /** The open template, or the one a new letter starts with; "novi" is one not saved yet. */
  template: string | null;
  /** The member a new letter is for. */
  member: string | null;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && uuid.test(value);
/** "i12" is letter 12 of Inbox, "s12" of Sent. */
export const isLetterId = (value: unknown): value is string =>
  typeof value === "string" && /^[is][1-9]\d{0,9}$/.test(value);

export function readMailView(params: URLSearchParams): MailView {
  const part = params.get("dio") ?? "";
  const mail = params.get("mail");
  const fresh = params.get("novi");
  const template = params.get("sablon");
  const member = params.get("za");
  return {
    part: Object.hasOwn(mailParts, part) ? (part as MailPart) : "primljeno",
    mail: isLetterId(mail) ? mail : null,
    fresh: fresh === "1" || isUuid(fresh) ? fresh : null,
    template: template === "novi" || isUuid(template) ? template : null,
    member: member && /^[A-Za-z0-9_-]{1,128}$/.test(member) ? member : null,
  };
}
export function mailViewPath(view: Partial<MailView>): string {
  const params = new URLSearchParams();
  if (view.part && view.part !== "primljeno") params.set("dio", view.part);
  if (view.mail) params.set("mail", view.mail);
  if (view.fresh) params.set("novi", view.fresh);
  if (view.template) params.set("sablon", view.template);
  if (view.member) params.set("za", view.member);
  return params.size ? `${mailboxPath}?${params}` : mailboxPath;
}
export const newLetterPath = (memberId: string) => mailViewPath({ fresh: "1", member: memberId });

export type Person = { name: string; email: string };
export type Letter = {
  id: string;
  /** Sent by us. */
  own: boolean;
  from: Person;
  to: Person[];
  /** Where an answer goes. */
  replyTo: string;
  subject: string;
  at: string;
  seen: boolean;
  /** The administration said that nothing more is owed, or that something still is. */
  mark: "done" | "waits" | null;
  words: string;
  messageId: string;
  references: string[];
};
export type Conversation = {
  /** Its newest letter. */
  id: string;
  letters: Letter[];
  subject: string;
  /** The other side. */
  person: Person;
  /** Our address it came to. */
  address: string;
  at: string;
  words: string;
  waits: boolean;
  unread: boolean;
  answered: boolean;
};

export const supportAddress = "podrska@ahibizz.com";
const ours = /@ahibizz\.com$/i;

/** Letters that name one another are one conversation. Newest conversation first. */
export function conversations(letters: readonly Letter[]): Conversation[] {
  const root = new Map<string, string>();
  const find = (id: string): string => {
    const up = root.get(id);
    if (up === undefined || up === id) return id;
    const top = find(up);
    root.set(id, top);
    return top;
  };
  for (const letter of letters) {
    const own = letter.messageId || letter.id;
    for (const other of letter.references) root.set(find(other), find(own));
  }
  const groups = new Map<string, Letter[]>();
  for (const letter of letters) {
    const key = find(letter.messageId || letter.id);
    groups.set(key, [...(groups.get(key) ?? []), letter]);
  }
  return [...groups.values()]
    .map((group) => {
      const all = group.sort((a, b) => a.at.localeCompare(b.at));
      const first = all[0] as Letter;
      const last = all.at(-1) as Letter;
      const received = all.filter((letter) => !letter.own);
      const newest = received.at(-1);
      return {
        id: last.id,
        letters: all,
        subject: first.subject,
        person: newest?.from ?? first.to[0] ?? first.from,
        address: newest?.to.find(({ email }) => ours.test(email))?.email ?? supportAddress,
        at: last.at,
        words: last.words,
        waits:
          newest?.mark === "waits" ||
          (!last.own && last.mark !== "done") ||
          // It came while our answer was on its way.
          Boolean(newest && !newest.seen && newest.mark !== "done"),
        unread: received.some((letter) => !letter.seen),
        // A letter we began is no answer; one that names a letter we no longer have, or says "Re:", is.
        answered:
          last.own &&
          (received.length > 0 || first.references.length > 0 || answerMark.test(first.subject)),
      };
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** An answer from the address of privacy goes from it; everything else from the support address. */
export const answersFrom = (address: string) =>
  address === "privatnost@ahibizz.com" ? address : supportAddress;

export type Attachment = { part: string; name: string; size: number };
export type OpenLetter = { id: string; text: string; attachments: Attachment[] };
/** What an address says about its sender: a member of ours, or nobody we know. */
export type Contact = { id: string; name: string; about: string };

export type MailTemplate = {
  id: string;
  category: string;
  name: string;
  subject: string;
  body: string;
};
export type MailDraft = {
  id: string;
  to: string;
  subject: string;
  body: string;
  /** The letter it answers. */
  answers: string | null;
  updatedAt: string;
};
export const mailLimits = {
  subject: 200,
  body: 6000,
  name: 80,
  files: 5,
  /** Together, before they are encoded; the sending service takes 20 MB with everything. */
  bytes: 10 * 1024 * 1024,
} as const;

/** "{{dan}}" in a text is a field that must be filled before the letter may go. */
export const mailField = /\{\{([^{}\n]{1,60})\}\}/g;
export const mailFields = (text: string) =>
  [...text.matchAll(mailField)].map((match) => match[1] as string);

/** The fields a letter still waits for. An answer carries its subject as the other side wrote it. */
export const openFields = ({
  subject,
  body,
  answers,
}: Pick<MailDraft, "subject" | "body" | "answers">) =>
  mailFields(answers ? body : `${subject}\n${body}`);

export const isEmail = (value: string) =>
  value.length <= 254 &&
  /^[^\s<>@,;:"()[\]\\]+@[^\s<>@,;:"()[\]\\]+\.[^\s<>@,;:"()[\]\\]+$/.test(value);

const answerMark = /^(re|odg|aw)\s*:/i;
export const answerSubject = (subject: string) =>
  answerMark.test(subject) ? subject : `Re: ${subject}`;

/** The new words of an answer, and what it repeats of the earlier letters. */
export function splitQuoted(text: string): { text: string; quoted: string } {
  const lines = text.split("\n");
  let from = lines.length;
  while (from > 0 && /^\s*(>.*)?$/.test(lines[from - 1] as string)) from--;
  while (from < lines.length && !(lines[from] as string).trim()) from++;
  if (from === lines.length) return { text: text.trimEnd(), quoted: "" };
  // "Dana 26. 12. 2026. AhiBizz je napisao:" stands above what is quoted, sometimes on two lines.
  let head = from;
  while (head > 0 && !(lines[head - 1] as string).trim()) head--;
  if (head > 0 && /:\s*$/.test(lines[head - 1] as string)) {
    head--;
    if (head > 0 && (lines[head - 1] as string).trim() && !/\d{4}/.test(lines[head] as string))
      head--;
    from = head;
  }
  return {
    text: lines.slice(0, from).join("\n").trimEnd(),
    quoted: lines.slice(from).join("\n").trim(),
  };
}

/**
 * A letter written only as HTML, as words. The result is shown as text, never as markup. Each step
 * stays linear on a letter made to be slow: what never ends is taken to the end.
 */
export function htmlWords(html: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
  };
  return html
    .replace(/<!--[\s\S]*?(-->|$)/g, "")
    .replace(/<(style|script|head|title)\b[\s\S]*?(<\/\1\s*>|$)/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<li\b[^<>]*>/gi, "\n- ")
    .replace(/<br\b[^<>]*>|<\/(p|div|tr|h[1-6]|ul|ol|table|blockquote)\s*>/gi, "\n")
    .replace(/<[^>]*(>|$)/g, "")
    .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (whole, ten, hex, name) => {
      if (name) return named[name.toLowerCase()] ?? whole;
      const code = ten ? Number(ten) : Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
