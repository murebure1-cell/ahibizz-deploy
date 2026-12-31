"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useId, useRef, useState } from "react";
import { readAdminAccountDecision, readAdminAccountMail } from "../../lib/admin-accounts";
import {
  type MemberCard as Member,
  type MemberEvent,
  type MemberEventKind,
  type MemberHistoryPart,
  memberHistoryParts,
  memberNoteLimit,
} from "../../lib/admin-member-card";
import { adminBusinessPath, adminSectionPath, membersBack } from "../../lib/admin-navigation";
import { groupDigits, kmText, plainDate } from "../../lib/admin-overview";
import {
  AdminRequestError,
  adminActorRequest,
  errorMessage,
  responseData,
} from "../../lib/admin-responses";
import { addDays, dateKey } from "../../lib/booking-time";
import { clockTime, happenedAt, recentDay, reminderDay } from "../../lib/display-date";
import { newLetterPath } from "../../lib/mailbox";
import {
  accountWarningsPath,
  createModerationAdminApi,
  moderationLimits,
} from "../../lib/moderation";
import { packageName } from "../../lib/packages";
import { idempotencyKey, moderationErrorText } from "../moderation/errors";
import {
  type PhIconData,
  phBell,
  phCaretRight,
  phChatCircle,
  phCreditCard,
  phDotsThree,
  phEnvelopeSimple,
  phFlag,
  phLockSimple,
  phPencilSimple,
  phPhone,
  phProhibit,
  phSealCheck,
  phStorefront,
  phUserPlus,
  phWarningCircle,
} from "../ph-icons";
import {
  PanelFace,
  PanelFact,
  PanelGroup,
  PanelItem,
  PanelList,
  PanelSegment,
  Ph,
  panel,
} from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { PackageDialog } from "./AccountPackage";
import { AdminCrumb } from "./AdminScreen";
import { useAdminShell } from "./AdminShell";
import { requestKey } from "./admin-data";
import { reminderIcon } from "./case-icons";
import { type AdminMessage, MessageSheet } from "./MessageSheet";
import styles from "./member-card.module.css";
import { VerificationDialog } from "./ProfileVerification";

const icons: Record<MemberEventKind, PhIconData> = {
  note: phPencilSimple,
  held: phWarningCircle,
  payment: phCreditCard,
  business: phStorefront,
  question: phChatCircle,
  report: phFlag,
  account: phUserPlus,
};
const moderation = createModerationAdminApi();
const firstLine = (words: string) => words.split("\n", 1)[0] ?? "";
/** "061 234 567" as a telephone reads it. */
const dial = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** One change on the card at a time: what it is, what it said when it ended, and a fresh card. */
function useChange() {
  const router = useRouter();
  const { refresh } = useAdminShell();
  const [busy, setBusy] = useState("");
  const [said, setSaid] = useState<{ words: string; failed: boolean } | null>(null);
  async function change(
    name: string,
    work: () => Promise<string>,
    refusal: (failure: unknown) => string = errorMessage,
  ): Promise<boolean> {
    if (busy) return false;
    setBusy(name);
    setSaid(null);
    try {
      const words = await work();
      if (words) setSaid({ words, failed: false });
      return true;
    } catch (failure) {
      setSaid({ words: refusal(failure), failed: true });
      return false;
    } finally {
      setBusy("");
      // What the server holds now, after a refusal as well: somebody may have been faster.
      router.refresh();
      refresh();
    }
  }
  return { busy, said, change, clear: () => setSaid(null) };
}

/** Kartica člana: what is agreed, what happened and what the member holds, on one page. */
export function MemberCard({ accountId, member }: { accountId: string; member: Member }) {
  const { busy, said, change, clear } = useChange();
  const [message, setMessage] = useState<AdminMessage | null>(null);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState<"suspend" | "reject" | "correct" | null>(null);
  const [dialog, setDialog] = useState<"membership" | "verification" | null>(null);
  const [writing, setWriting] = useState(false);
  const words = useRef<HTMLTextAreaElement>(null);
  const now = new Date();
  const request = adminActorRequest(accountId);
  const send = async (path: string, method: string, body: unknown) =>
    responseData(
      await request(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const account = `/api/admin/accounts/${encodeURIComponent(member.id)}`;
  const notes = `/api/admin/clanovi/${encodeURIComponent(member.id)}/biljeske`;

  const decide = (approval: "approved" | "suspended") => {
    setMenu(false);
    return change(
      approval,
      async () => {
        const answer = await send(account, "PATCH", { approval, expected: member.approval });
        readAdminAccountDecision(answer, member.id, approval);
        if (approval === "approved")
          return member.approval === "suspended" ? "Nalog je ponovo aktivan." : "Nalog je odobren.";
        return member.approval === "pending" ? "Prijava je odbijena." : "Nalog je suspendovan.";
      },
      (failure) =>
        failure instanceof AdminRequestError && failure.status === 409
          ? "Stanje naloga se u međuvremenu promijenilo. Ovo je sadašnje stanje."
          : errorMessage(failure),
    );
  };
  const ask = (what: "suspend" | "reject" | "correct") => {
    clear();
    setAsking(what);
    setMenu(true);
  };
  const suspend = async (reason: string, key: string) => {
    const done = await change(
      "suspended",
      async () => {
        await moderation.suspendAccount(member.id, reason, key, accountId);
        return `Nalog je suspendovan. ${member.name} dobija email s razlogom.`;
      },
      moderationErrorText,
    );
    if (done) setMenu(false);
  };
  const correct = async (name: string, email: string) => {
    const moved = email.trim().toLowerCase() !== member.email.toLowerCase();
    const done = await change(
      "correct",
      async () => {
        await send(account, "PATCH", {
          correct: { name, email },
          expected: { name: member.name, email: member.email },
        });
        if (!moved || member.approval === "suspended") return "Podaci su ispravljeni.";
        try {
          readAdminAccountMail(
            await send(account, "PATCH", { send: "verification" }),
            "verification",
          );
          return `Email je ispravljen. Link za potvrdu je poslan na ${email.trim()}.`;
        } catch {
          return "Email je ispravljen, ali link za potvrdu nije poslan. Pošalji ga ponovo za minut.";
        }
      },
      (failure) => {
        if (!(failure instanceof AdminRequestError)) return errorMessage(failure);
        if (failure.code === "EMAIL_TAKEN") return "Drugi nalog već koristi ovu email adresu.";
        if (failure.code === "EMAIL_ALREADY_VERIFIED")
          return "Ova osoba je u međuvremenu potvrdila email, pa se više ne mijenja ovdje.";
        if (failure.status === 409) return "Podaci su se u međuvremenu promijenili. Otvori ponovo.";
        if (failure.status === 400) return "Provjeri ime i email adresu.";
        return errorMessage(failure);
      },
    );
    if (done) setMenu(false);
  };
  const mail = (kind: "verification" | "password") => {
    setMenu(false);
    return change(
      kind,
      async () => {
        readAdminAccountMail(await send(account, "PATCH", { send: kind }), kind);
        return kind === "verification"
          ? `Novi link za potvrdu emaila je poslan na ${member.email}.`
          : `Link za novu lozinku je poslan na ${member.email}.`;
      },
      (failure) =>
        failure instanceof AdminRequestError && failure.status === 409
          ? "Ova osoba je već potvrdila email."
          : "Email nije poslan. Pokušaj ponovo za minut.",
    );
  };
  const remind = (id: string, on: string | null) =>
    change("reminder", async () => {
      await send(notes, "PATCH", { id, on });
      return "";
    });

  const published = member.businesses.find((business) => business.published);
  const compose = () =>
    setMessage({
      recipient: member.name,
      to: published
        ? { businessId: published.id, title: published.title }
        : { memberId: member.id },
      body: "",
    });
  const line = [member.city, member.email, member.phone].filter(Boolean).join(" · ");
  const more = (className: string) => (
    <button
      type="button"
      className={`${panel.round} ${className}`}
      aria-label="Još radnji"
      aria-haspopup="dialog"
      onClick={() => {
        setAsking(null);
        setMenu(true);
      }}
    >
      <Ph icon={phDotsThree} size={24} />
    </button>
  );
  return (
    <main id="glavni-sadrzaj" className={panel.page}>
      <div className={styles.top}>
        <AdminCrumb {...membersBack} />
        {!member.administration && more("")}
      </div>
      <header className={styles.head}>
        <div className={styles.person}>
          <span className={panel.wide}>
            <PanelFace name={member.name} size={68} />
          </span>
          <span className={panel.narrow}>
            <PanelFace name={member.name} size={76} />
          </span>
          <div>
            <h1>{member.name}</h1>
            <p className={panel.wide}>{line}</p>
            <p className={panel.narrow}>
              {member.city && `${member.city} · `}član od {plainDate(member.joined)}
            </p>
          </div>
        </div>
        {!member.administration && (
          <div className={`${styles.actions} ${panel.wide}`}>
            <button type="button" className={panel.main} onClick={compose}>
              Pošalji poruku
            </button>
            <Link className={panel.quiet} href={newLetterPath(member.id)} prefetch={false}>
              Email
            </Link>
            {member.phone && (
              <a className={panel.quiet} href={dial(member.phone)}>
                Pozovi
              </a>
            )}
            {more("")}
          </div>
        )}
      </header>
      {!member.administration && (
        <div className={styles.tiles}>
          <button type="button" onClick={compose}>
            <Ph icon={phChatCircle} />
            Poruka
          </button>
          {member.phone && (
            <a href={dial(member.phone)}>
              <Ph icon={phPhone} />
              Pozovi
            </a>
          )}
          <Link href={newLetterPath(member.id)} prefetch={false}>
            <Ph icon={phEnvelopeSimple} />
            Email
          </Link>
          <button
            type="button"
            aria-expanded={writing}
            onClick={() => {
              setWriting(true);
              requestAnimationFrame(() => words.current?.focus());
            }}
          >
            <Ph icon={phPencilSimple} />
            Bilješka
          </button>
        </div>
      )}
      {said && (
        <p
          className={said.failed ? panel.error : panel.done}
          role={said.failed ? "alert" : "status"}
        >
          {said.words}
        </p>
      )}
      <div className={panel.columns}>
        <div>
          <Standing
            member={member}
            busy={busy !== ""}
            approve={() => void decide("approved")}
            reject={() => ask("reject")}
            mail={mail}
          />
          {member.reminders.map((item) => (
            <Reminder
              key={item.id}
              words={firstLine(item.body)}
              day={reminderDay(item.on, now)}
              busy={busy !== ""}
              change={(on) => remind(item.id, on)}
            />
          ))}
          <Composer
            open={writing}
            field={words}
            busy={busy !== ""}
            save={async (id, body, on) => {
              const saved = await change("note", async () => {
                await send(notes, "POST", { id, body, on });
                return "";
              });
              if (saved) setWriting(false);
              return saved;
            }}
          />
          <History events={member.events} now={now} />
        </div>
        <div>
          <Facts member={member} now={now} />
        </div>
      </div>
      <MessageSheet
        accountId={accountId}
        message={message}
        ready={["mapa", "dopuna"]}
        onClose={() => setMessage(null)}
      />
      <Sheet
        open={menu}
        onClose={() => setMenu(false)}
        title={asking ? askTitles[asking] : member.name}
        closeLabel="Zatvori"
      >
        {asking === "suspend" ? (
          <SuspendForm
            name={member.name}
            busy={busy !== ""}
            error={said?.failed ? said.words : ""}
            suspend={suspend}
          />
        ) : asking === "correct" ? (
          <CorrectForm
            member={member}
            busy={busy !== ""}
            error={said?.failed ? said.words : ""}
            correct={correct}
          />
        ) : asking === "reject" ? (
          <div className={styles.confirm}>
            <p>
              {member.name} se neće moći prijaviti.{" "}
              {member.emailVerified
                ? "Osoba odmah dobija email da nalog nije odobren."
                : "Email nije potvrđen, pa osoba ne dobija obavijest."}
            </p>
            <button
              type="button"
              className={panel.danger}
              disabled={busy !== ""}
              onClick={() => void decide("suspended")}
            >
              Odbij prijavu
            </button>
          </div>
        ) : (
          <div className={styles.menu}>
            <PanelList>
              <PanelItem
                icon={phPencilSimple}
                title={member.emailVerified ? "Ispravi ime" : "Ispravi ime ili email"}
                onClick={() => ask("correct")}
              />
              {!member.emailVerified && (
                <PanelItem
                  icon={phEnvelopeSimple}
                  title="Pošalji novi link za potvrdu emaila"
                  chevron={false}
                  onClick={() => void mail("verification")}
                />
              )}
              <PanelItem
                icon={phLockSimple}
                title="Pošalji link za novu lozinku"
                chevron={false}
                onClick={() => void mail("password")}
              />
              <PanelItem
                icon={phSealCheck}
                title="Verifikacija profila"
                onClick={() => {
                  setMenu(false);
                  setDialog("verification");
                }}
              />
              {member.approval === "approved" && (
                <PanelItem
                  icon={phCreditCard}
                  title="Promijeni članarinu"
                  onClick={() => {
                    setMenu(false);
                    setDialog("membership");
                  }}
                />
              )}
              <PanelItem icon={phFlag} title="Opomene" href={accountWarningsPath(member.id)} />
              {member.approval !== "suspended" && (
                <PanelItem
                  icon={phProhibit}
                  tone="danger"
                  title={member.approval === "pending" ? "Odbij prijavu" : "Suspenduj nalog"}
                  onClick={() => ask(member.approval === "pending" ? "reject" : "suspend")}
                />
              )}
            </PanelList>
          </div>
        )}
      </Sheet>
      {dialog === "membership" && (
        <PackageDialog
          actorId={accountId}
          id={member.id}
          close={() => {
            setDialog(null);
            void change("read", async () => "");
          }}
        />
      )}
      {dialog === "verification" && (
        <VerificationDialog
          actorId={accountId}
          kind="person"
          id={member.id}
          canGrant={member.emailVerified && member.approval === "approved"}
          close={() => {
            setDialog(null);
            void change("read", async () => "");
          }}
        />
      )}
    </main>
  );
}

const askTitles = {
  suspend: "Suspendovati nalog?",
  reject: "Odbiti prijavu?",
  correct: "Ispravi podatke",
} as const;

/** The reason goes to the person by e-mail, so the account is never closed without one. */
function SuspendForm({
  name,
  busy,
  error,
  suspend,
}: {
  name: string;
  busy: boolean;
  error: string;
  suspend: (reason: string, key: string) => void;
}) {
  const [reason, setReason] = useState("");
  // One key for the whole sheet: a retry after a lost answer is not a second suspension.
  const [key] = useState(idempotencyKey);
  const [least, most] = moderationLimits.reason;
  return (
    <form
      className={styles.confirm}
      onSubmit={(event) => {
        event.preventDefault();
        suspend(reason.trim(), key);
      }}
    >
      <p>
        {name} se neće moći prijaviti, a djelatnosti tog naloga se neće vidjeti dok nalog ne vratiš.
        Osoba odmah dobija email s razlogom.
      </p>
      <label className={panel.field}>
        <span>Razlog koji osoba vidi, najmanje {least} znakova</span>
        <textarea
          className={panel.input}
          rows={4}
          required
          maxLength={most}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        className={panel.danger}
        disabled={busy || Array.from(reason.trim()).length < least}
      >
        Suspenduj nalog
      </button>
    </form>
  );
}

/** What was mistyped at sign-up; an address somebody has confirmed stays as it is. */
function CorrectForm({
  member,
  busy,
  error,
  correct,
}: {
  member: Member;
  busy: boolean;
  error: string;
  correct: (name: string, email: string) => void;
}) {
  const [name, setName] = useState(member.name);
  const [email, setEmail] = useState(member.email);
  const same = name.trim() === member.name && email.trim() === member.email;
  return (
    <form
      className={styles.confirm}
      onSubmit={(event) => {
        event.preventDefault();
        correct(name.trim(), email.trim());
      }}
    >
      <label className={panel.field}>
        <span>Ime i prezime</span>
        <input
          className={panel.input}
          required
          maxLength={100}
          autoComplete="off"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {member.emailVerified ? (
        <p>Email {member.email} je potvrđen, pa se ovdje ne mijenja.</p>
      ) : (
        <>
          <label className={panel.field}>
            <span>Email</span>
            <input
              className={panel.input}
              type="email"
              required
              maxLength={254}
              autoComplete="off"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {member.approval !== "suspended" && <p>Na novu adresu odmah ide link za potvrdu.</p>}
        </>
      )}
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={panel.main} disabled={busy || same || !name.trim()}>
        Sačuvaj
      </button>
    </form>
  );
}

/** What stops the account, or waits for a decision about it; nothing when all is in order. */
function Standing({
  member,
  busy,
  approve,
  reject,
  mail,
}: {
  member: Member;
  busy: boolean;
  approve: () => void;
  reject: () => void;
  mail: (kind: "verification") => void;
}) {
  if (member.administration)
    return <Strip icon={phLockSimple} title="Nalog administracije" sub="Ovdje se ne mijenja." />;
  const back = member.emailVerified && (
    <button
      type="button"
      className={`${panel.main} ${panel.small}`}
      disabled={busy}
      onClick={approve}
    >
      {member.approval === "suspended" ? "Vrati nalog" : "Odobri"}
    </button>
  );
  if (member.approval === "suspended")
    return (
      <Strip
        icon={phProhibit}
        tone="danger"
        title="Nalog je suspendovan"
        sub="Osoba se ne može prijaviti."
      >
        {back}
      </Strip>
    );
  if (!member.emailVerified)
    return (
      <Strip
        icon={phEnvelopeSimple}
        title="Email nije potvrđen"
        sub="Osoba se još ne može prijaviti."
      >
        <button
          type="button"
          className={`${panel.quiet} ${panel.small}`}
          disabled={busy}
          onClick={() => mail("verification")}
        >
          Pošalji novi link
        </button>
      </Strip>
    );
  if (member.approval === "pending")
    return (
      <Strip icon={phUserPlus} title="Nalog čeka odobrenje" sub="Email je potvrđen.">
        <button
          type="button"
          className={`${panel.danger} ${panel.small}`}
          disabled={busy}
          onClick={reject}
        >
          Odbij
        </button>
        {back}
      </Strip>
    );
  return null;
}

function Strip({
  icon,
  tone,
  title,
  sub,
  children,
}: {
  icon: PhIconData;
  tone?: "danger";
  title: string;
  sub: string;
  children?: ReactNode;
}) {
  return (
    <div className={styles.strip} data-tone={tone}>
      <Ph icon={icon} size={24} />
      <span className={styles.words}>
        <strong>{title}</strong>
        <span>{sub}</span>
      </span>
      {children}
    </div>
  );
}

/** Tomorrow, in three days, in a week, or a day of one's own. */
function Days({ value, onPick }: { value: string | null; onPick: (day: string) => void }) {
  const today = dateKey(new Date(), "Europe/Sarajevo");
  const choices = [
    { label: "Sutra", day: addDays(today, 1) },
    { label: "Za 3 dana", day: addDays(today, 3) },
    { label: "Za sedmicu", day: addDays(today, 7) },
  ];
  return (
    <div className={styles.days}>
      <div className={panel.chips}>
        {choices.map(({ label, day }) => (
          <button key={day} type="button" aria-pressed={value === day} onClick={() => onPick(day)}>
            {label}
          </button>
        ))}
      </div>
      <input
        type="date"
        aria-label="Drugi dan"
        min={today}
        max={addDays(today, 730)}
        value={value ?? ""}
        onChange={(event) => event.target.value && onPick(event.target.value)}
      />
    </div>
  );
}
/** "za petak", "za srijedu", "za 2. 1." */
const forDay = (day: string) => day.replace(/(?<=srijed|subot|nedjelj)a$/, "u");

function Reminder({
  words,
  day,
  busy,
  change,
}: {
  words: string;
  day: { text: string; due: boolean };
  busy: boolean;
  change: (on: string | null) => Promise<boolean>;
}) {
  const [moving, setMoving] = useState(false);
  return (
    <div className={styles.strip}>
      <Ph icon={reminderIcon(words)} size={24} />
      <button
        type="button"
        className={styles.words}
        aria-expanded={moving}
        onClick={() => setMoving(!moving)}
      >
        <strong>{words}</strong>
        <span data-due={day.due || undefined}>Podsjetnik za {forDay(day.text)}</span>
      </button>
      <button
        type="button"
        className={`${panel.quiet} ${panel.small} ${panel.wide}`}
        aria-expanded={moving}
        onClick={() => setMoving(!moving)}
      >
        Pomjeri
      </button>
      <button
        type="button"
        className={`${panel.quiet} ${panel.small} ${styles.done}`}
        disabled={busy}
        onClick={() => void change(null)}
      >
        Urađeno
      </button>
      {moving && (
        <Days value={null} onPick={(on) => void change(on).then((moved) => setMoving(!moved))} />
      )}
    </div>
  );
}

function Composer({
  open,
  field,
  busy,
  save,
}: {
  open: boolean;
  field: React.RefObject<HTMLTextAreaElement | null>;
  busy: boolean;
  save: (id: string, body: string, on: string | null) => Promise<boolean>;
}) {
  const label = useId();
  const [body, setBody] = useState("");
  const [on, setOn] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  // The same note sent again after a lost answer stays one note; with other words or another day
  // it is a new one.
  const [key, setKey] = useState("");
  function remind(day: string | null) {
    setOn(day);
    setKey("");
  }
  return (
    <form
      className={styles.composer}
      data-open={open || undefined}
      onSubmit={async (event) => {
        event.preventDefault();
        if (!body.trim()) return field.current?.focus();
        const id = key || requestKey();
        setKey(id);
        if (!(await save(id, body.trim(), on))) return;
        setBody("");
        setOn(null);
        setAsking(false);
        setKey("");
      }}
    >
      <label htmlFor={label} className={panel.srOnly}>
        Bilješka
      </label>
      <textarea
        id={label}
        ref={field}
        rows={2}
        maxLength={memberNoteLimit}
        placeholder="Zapiši šta je dogovoreno. Vidi samo administracija."
        value={body}
        onChange={(event) => {
          setBody(event.target.value);
          setKey("");
        }}
      />
      {asking && <Days value={on} onPick={(day) => remind(day === on ? null : day)} />}
      <div className={styles.foot}>
        <button
          type="button"
          className={panel.link}
          data-quiet=""
          aria-expanded={asking}
          onClick={() => {
            setAsking(!asking);
            if (asking) remind(null);
          }}
        >
          <Ph icon={phBell} size={20} />
          {on ? `Podsjeti me: ${reminderDay(on, new Date()).text}` : "Podsjeti me"}
        </button>
        <button type="submit" className={panel.quiet} disabled={busy}>
          Sačuvaj bilješku
        </button>
      </div>
    </form>
  );
}

function History({ events, now }: { events: Member["events"]; now: Date }) {
  const [part, setPart] = useState<MemberHistoryPart>("all");
  const kinds: readonly MemberEventKind[] | null = memberHistoryParts[part].kinds;
  const shown = kinds ? events.filter((event) => kinds.includes(event.kind)) : events;
  return (
    <>
      <div className={styles.historyHead}>
        <h2>Historija</h2>
        <div className={panel.wide}>
          <PanelSegment
            label="Dijelovi historije"
            parts={(Object.keys(memberHistoryParts) as MemberHistoryPart[]).map((id) => ({
              label: memberHistoryParts[id].label,
              current: id === part,
              onSelect: () => setPart(id),
            }))}
          />
        </div>
      </div>
      <ul className={styles.events}>
        {shown.map((event) => (
          <li key={event.id}>
            <Event event={event} now={now} />
          </li>
        ))}
        {shown.length === 0 && (
          <li className={panel.empty}>
            {part === "notes" ? "Još nema bilješki." : "Ovdje se ništa nije desilo."}
          </li>
        )}
      </ul>
    </>
  );
}

function Event({ event, now }: { event: MemberEvent; now: Date }) {
  const day = recentDay(event.at, now, "bs");
  const inside = (
    <>
      <span data-tone={event.kind === "held" ? "danger" : undefined}>
        <Ph icon={icons[event.kind]} />
      </span>
      <span className={styles.happened}>
        <strong>{event.title}</strong>
        {event.detail && <span>{event.detail}</span>}
      </span>
      <time dateTime={event.at}>
        <span className={panel.wide}>{happenedAt(event.at, now)}</span>
        <span className={panel.narrow}>
          {day === "danas" ? clockTime(event.at).replace(/^0/, "") : day}
        </span>
      </time>
      {event.href && <Ph icon={phCaretRight} size={16} />}
    </>
  );
  return event.href ? (
    <Link href={event.href} prefetch={false} className={styles.event}>
      {inside}
    </Link>
  ) : (
    <div className={styles.event}>{inside}</div>
  );
}

function Facts({ member, now }: { member: Member; now: Date }) {
  const { count, sum } = member.reviews;
  return (
    <>
      {member.membership && (
        <PanelGroup title="Članarina i krediti">
          <PanelFact label="Članarina" tone={member.membership === "business" ? "gold" : undefined}>
            {packageName(member.membership)}
          </PanelFact>
          {member.paidThrough ? (
            <PanelFact label="Plaćena do">{plainDate(member.paidThrough)}</PanelFact>
          ) : (
            member.freeUntil && (
              <PanelFact label="Besplatna do">{plainDate(member.freeUntil)}</PanelFact>
            )
          )}
          {member.credits !== null && (
            <PanelFact label="Ahi krediti">
              {member.credits === "unlimited" ? "bez ograničenja" : groupDigits(member.credits)}
            </PanelFact>
          )}
          {member.aidLeft !== null && (
            <PanelItem
              title="Pomoć udruženja"
              end={member.aidLeft ? `duguje ${kmText(member.aidLeft / 100)}` : "sve vraćeno"}
              href={adminSectionPath("aid")}
            />
          )}
          <PanelItem
            title="Uplate i računi"
            plain
            href={`${adminSectionPath("payments")}&clan=${encodeURIComponent(member.id)}`}
          />
        </PanelGroup>
      )}
      {member.businesses.length > 0 && (
        <PanelGroup title="Djelatnosti">
          {member.businesses.map((business) => (
            <PanelItem
              key={business.id}
              title={business.title}
              sub={
                business.tone === "danger" || business.tone === "warn" ? (
                  <span className={panel.tone} data-tone={business.tone}>
                    {business.label}
                  </span>
                ) : (
                  business.label
                )
              }
              href={adminBusinessPath(business.id)}
            />
          ))}
        </PanelGroup>
      )}
      <PanelGroup title="Nalog">
        <PanelFact label="Broj člana">{member.number}</PanelFact>
        <PanelFact label="Zadnja prijava">
          {member.lastSeen ? happenedAt(member.lastSeen, now) : "nijednom"}
        </PanelFact>
        {member.devices.length > 0 && (
          <PanelFact label="Uređaji">{member.devices.join(", ")}</PanelFact>
        )}
        <PanelFact label="Opomene" tone={member.warnings ? "danger" : undefined}>
          {member.warnings || "nijedna"}
        </PanelFact>
        <PanelFact label="Recenzije">
          {count ? `${(sum / count).toFixed(1).replace(".", ",")} od 5 (${count})` : "nijedna"}
        </PanelFact>
      </PanelGroup>
      <p className={panel.note}>Privatne poruke člana ovdje se ne vide.</p>
    </>
  );
}
