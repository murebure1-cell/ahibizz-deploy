import { counted } from "../../lib/admin-overview";
import { clockTime } from "../../lib/display-date";
import { type LandingDoc, landingSectionNames } from "../../lib/landing-editor";

/** Where the work on a page stands; both editors say it in the same words beside "Objavi". */
export type DraftState = {
  busy: "save" | "publish" | null;
  /** Another window has saved a newer draft. */
  conflict: boolean;
  /** Something typed is not in the draft yet; a name says where it stands. */
  unsaved: boolean | string;
  /** The draft differs from what visitors see. */
  changed: boolean;
  savedAt: Date | null;
};

export function draftWords({ busy, conflict, unsaved, changed, savedAt }: DraftState): string {
  if (busy) return busy === "publish" ? "Objavljujem…" : "Čuvam…";
  if (conflict) return "Postoji novija verzija";
  if (unsaved) return unsaved === true ? "Nije sačuvano" : `Nije sačuvano: ${unsaved}`;
  if (!changed) return "Sve je objavljeno";
  return savedAt ? `Nacrt sačuvan u ${clockTime(savedAt)}, nije objavljen` : "Nacrt nije objavljen";
}

/**
 * Sends one write at a time, each on the state the one before it left behind: a text is saved as
 * its field is left, and the click that left it may be the next change.
 */
export function oneAtATime<State>(state: State) {
  let last: Promise<unknown> = Promise.resolve();
  return <Reply extends { ok: true; state: State } | { ok: false }>(
    send: (now: State) => Promise<Reply>,
    /** The reply when none came: the connection broke. */
    lost: Reply,
  ): Promise<{ before: State; reply: Reply }> => {
    const turn = last.then(async () => {
      const before = state;
      const reply = await send(before).catch(() => lost);
      if (reply.ok) state = reply.state;
      return { before, reply };
    });
    last = turn;
    return turn;
  };
}

const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
const changedKeys = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => differs(a[key], b[key]))
    .length;

/** What publishing would change for visitors, in a few lines; none when nothing would. */
export function landingChanges(draft: LandingDoc, live: LandingDoc): string[] {
  const lines: string[] = [];
  const order = (doc: LandingDoc) => doc.sections.map((item) => item.id);
  if (differs(order(draft), order(live))) lines.push("Novi redoslijed dijelova");
  for (const item of draft.sections) {
    const before = live.sections.find((other) => other.id === item.id);
    const name = landingSectionNames[item.id];
    if (before?.hidden !== item.hidden)
      lines.push(`${item.hidden ? "Sakriveno" : "Ponovo vidljivo"}: ${name}`);
    else if (differs(before, item)) lines.push(`Novi izgled: ${name}`);
  }
  const texts = changedKeys(draft.texts, live.texts);
  if (texts) lines.push(counted(texts, ["tekst", "teksta", "tekstova"]));
  const pictures = changedKeys(draft.images, live.images);
  if (pictures) lines.push(counted(pictures, ["slika", "slike", "slika"]));
  if (differs(draft.theme, live.theme)) lines.push("Boja isticanja");
  return lines;
}
