"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { memberViewQuery, readMemberPage } from "../../lib/admin-members";
import { memberCardPath } from "../../lib/admin-navigation";
import {
  AdminRequestError,
  adminActorRequest,
  errorMessage,
  responseData,
} from "../../lib/admin-responses";
import { clockTime, happenedAt, recentDay, shortDate } from "../../lib/display-date";
import {
  answerSubject,
  answersFrom,
  type Contact,
  type Conversation,
  isEmail,
  type MailDraft,
  type MailPart,
  type MailTemplate,
  type MailView,
  mailLimits,
  mailParts,
  mailViewPath,
  type OpenLetter,
  type Person,
  readMailView,
  splitQuoted,
  supportAddress,
} from "../../lib/mailbox";
import {
  phArrowBendUpLeft,
  phCaretDown,
  phCaretLeft,
  phCaretRight,
  phEnvelopeSimple,
  phImage,
  phPencilSimple,
  phSealCheck,
  phTrash,
  phX,
} from "../ph-icons";
import { PanelFace, PanelSearch, PanelSegment, Ph, panel } from "../ui/Panel";
import { AdminState } from "./AdminScreen";
import { useAdminShell } from "./AdminShell";
import { requestKey, useAdminResource } from "./admin-data";
import { FieldWords, MailTemplates, templatesPath } from "./MailTemplates";
import { draftsPath, fileSize, MailWriter, useMailDraft } from "./MailWriter";
import styles from "./mailbox.module.css";

type Mail = { list: Conversation[]; contacts: Record<string, Contact> };
type Sending = { draft: MailDraft; back: string; state: "waits" | "goes" };
const undoSeconds = 6;
const array = <T,>(value: unknown): T[] => {
  if (!Array.isArray(value)) throw new Error("Invalid mail");
  return value;
};
const onPhone = () => window.matchMedia("(max-width: 900px)").matches;

/** "Pošta" (drawings approved on 2026-12-26). What is open is the address, see readMailView. */
export function Mailbox({ accountId }: { accountId: string }) {
  const params = useSearchParams()?.toString() ?? "";
  const view = useMemo(() => readMailView(new URLSearchParams(params)), [params]);
  const go = useCallback((next: Partial<MailView>) => {
    window.history.pushState(null, "", mailViewPath(next));
    if (onPhone()) window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const { refresh } = useAdminShell();

  const [words, setWords] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const typed = setTimeout(() => setQ(words.trim()), 350);
    return () => clearTimeout(typed);
  }, [words]);
  const mail = useAdminResource<{ mail: Mail | null }>(
    accountId,
    `/api/admin/posta${q ? `?q=${encodeURIComponent(q)}` : ""}`,
    null,
    (value) => {
      const { mail: found } = value as { mail: Mail | null };
      if (found) array(found.list);
      return { mail: found };
    },
  );
  const { reload } = mail;
  useEffect(() => {
    const every = setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, 60_000);
    return () => clearInterval(every);
  }, [reload]);

  const savedTemplates = useAdminResource(accountId, templatesPath, "templates", (value) =>
    array<MailTemplate>(value),
  );
  const savedDrafts = useAdminResource(accountId, draftsPath, "drafts", (value) =>
    array<MailDraft>(value),
  );
  const [templates, setTemplates] = useState<MailTemplate[] | null>(null);
  const [drafts, setDrafts] = useState<MailDraft[] | null>(null);
  // A refresh that fails takes nothing off the screen: somebody may be writing on it.
  const [good, setGood] = useState<{ mail: Mail | null } | null>(null);
  useEffect(() => {
    if (mail.data) setGood(mail.data);
  }, [mail.data]);
  useEffect(() => {
    if (savedTemplates.data) setTemplates(savedTemplates.data);
  }, [savedTemplates.data]);
  useEffect(() => {
    if (savedDrafts.data) setDrafts(savedDrafts.data);
  }, [savedDrafts.data]);
  const keepDraft = useCallback((id: string, draft: MailDraft | null) => {
    setDrafts((now) => {
      const rest = (now ?? []).filter((one) => one.id !== id);
      return draft ? [draft, ...rest] : rest;
    });
  }, []);
  /** Files are not part of a kept draft; they last as long as this screen. */
  const files = useRef(new Map<string, File[]>());

  const [sending, setSending] = useState<Sending | null>(null);
  const [toast, setToast] = useState<{ text: string; draft?: string } | null>(null);
  const [round, setRound] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flight = useRef<(() => void) | null>(null);
  // Who leaves "Pošta" has no undo any more: the letter goes at once.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      flight.current?.();
    },
    [],
  );
  useEffect(() => {
    if (!sending) return;
    // Closed now, the letter would stay a draft: the browser asks first.
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [sending]);
  useEffect(() => {
    if (!toast || toast.draft) return;
    const over = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(over);
  }, [toast]);

  function send(draft: MailDraft) {
    const back = window.location.pathname + window.location.search;
    setToast(null);
    setSending({ draft, back, state: "waits" });
    const leave = async () => {
      flight.current = null;
      setSending({ draft, back, state: "goes" });
      const form = new FormData();
      form.set("draft", draft.id);
      for (const file of files.current.get(draft.id) ?? []) form.append("file", file);
      try {
        const answer = await responseData(
          await adminActorRequest(accountId)("/api/admin/posta/salji", {
            method: "POST",
            body: form,
          }),
        );
        files.current.delete(draft.id);
        keepDraft(draft.id, null);
        setToast({
          text: answer.kept ? "Mail je poslan." : "Mail je poslan. Kopija nije sačuvana u Poslano.",
        });
        reload();
        refresh();
      } catch (error) {
        const gone = error instanceof AdminRequestError && error.code === "ALREADY_SENT";
        keepDraft(draft.id, gone ? null : draft);
        setToast({
          text: gone
            ? "Nacrt je već poslan ili obrisan na drugom uređaju."
            : error instanceof AdminRequestError
              ? error.code === "SEND_UNCERTAIN"
                ? "Veza je pukla pri slanju, mail je možda ipak otišao. Čeka i u nacrtima."
                : "Mail nije poslan. Čeka u nacrtima."
              : "Odgovor nije stigao. Pogledaj Poslano prije nego što pošalješ opet.",
          draft: draft.id,
        });
        savedDrafts.reload();
      } finally {
        setSending(null);
        setRound((value) => value + 1);
      }
    };
    flight.current = () => void leave();
    timer.current = setTimeout(leave, undoSeconds * 1000);
    if (!draft.answers) go({});
  }
  function undo() {
    if (!sending) return;
    clearTimeout(timer.current);
    flight.current = null;
    keepDraft(sending.draft.id, sending.draft);
    setSending(null);
    setRound((value) => value + 1);
    window.history.pushState(null, "", sending.back);
  }

  const list = good?.mail?.list ?? [];
  const waiting = list.filter((one) => one.waits).length;
  // The one that goes out is no longer anybody's draft; the undo brings it back.
  const open = (drafts ?? []).filter(({ id }) => id !== sending?.draft.id);
  const writing = view.fresh !== null;
  const deep = writing || view.mail || (view.part === "sabloni" && view.template);
  const conversation = view.mail
    ? list.find(({ letters }) => letters.some(({ id }) => id === view.mail))
    : undefined;
  const newLabel = view.part === "sabloni" ? "Novi šablon" : "Novi mail";
  const startNew = () =>
    go(view.part === "sabloni" ? { part: "sabloni", template: "novi" } : { fresh: "1" });

  return (
    <main
      id="glavni-sadrzaj"
      className={panel.page}
      data-dock={deep ? "hidden" : undefined}
      data-deep={writing ? "writing" : deep ? "reading" : undefined}
    >
      {!writing && (
        <>
          <header className={`${panel.head} ${styles.head}`}>
            <h1 className={panel.title}>Pošta</h1>
            <button type="button" className={`${panel.main} ${panel.wide}`} onClick={startNew}>
              <Ph icon={phPencilSimple} size={18} />
              {newLabel}
            </button>
            <button type="button" className={styles.glass} aria-label={newLabel} onClick={startNew}>
              <Ph icon={phPencilSimple} size={22} />
            </button>
          </header>
          <div className={styles.head}>
            <PanelSegment
              label="Dijelovi: Pošta"
              parts={(Object.keys(mailParts) as MailPart[]).map((part) => ({
                label: mailParts[part],
                current: part === view.part,
                count: part === "primljeno" ? waiting : null,
                onSelect: () => go({ part }),
              }))}
            />
          </div>
        </>
      )}
      {good && mail.error && !writing && <AdminState of={mail} />}
      {writing ? (
        drafts && templates ? (
          <NewLetter
            key={`${view.fresh}-${view.member}-${view.template}-${round}`}
            accountId={accountId}
            view={view}
            draft={open.find(({ id }) => id === view.fresh)}
            templates={templates}
            files={files.current}
            busy={sending !== null}
            onSaved={keepDraft}
            onSend={send}
            onClose={() => go(view.fresh === "1" ? {} : { part: "nacrti" })}
          />
        ) : (
          <AdminState of={savedDrafts.error ? savedDrafts : savedTemplates} rows={3} />
        )
      ) : view.part === "sabloni" ? (
        templates ? (
          <MailTemplates
            accountId={accountId}
            templates={templates}
            open={view.template}
            onOpen={(template) => go({ part: "sabloni", template })}
            onWrite={(template) => go({ fresh: "1", template })}
            onChanged={(id, template) =>
              setTemplates((now) =>
                !template
                  ? (now ?? []).filter((one) => one.id !== id)
                  : now?.some((one) => one.id === id)
                    ? now.map((one) => (one.id === id ? template : one))
                    : [...(now ?? []), template],
              )
            }
          />
        ) : (
          <AdminState of={savedTemplates} rows={5} />
        )
      ) : view.part === "nacrti" ? (
        drafts ? (
          <Drafts
            accountId={accountId}
            drafts={open}
            onOpen={(draft) => go(draft.answers ? { mail: draft.answers } : { fresh: draft.id })}
            onDeleted={(id) => keepDraft(id, null)}
          />
        ) : (
          <AdminState of={savedDrafts} rows={3} />
        )
      ) : !good ? (
        <AdminState of={mail} rows={5} />
      ) : !good.mail ? (
        <Nothing title="Sanduče još nije povezano">
          Na serveru nedostaje lozinka za {supportAddress}. Šabloni i nacrti već rade.
        </Nothing>
      ) : (
        <div className={styles.split} data-open={view.mail ? "" : undefined}>
          <MailList
            list={
              view.part === "poslano"
                ? list.filter(({ letters }) => letters.some(({ own }) => own))
                : list
            }
            sent={view.part === "poslano"}
            current={conversation?.id}
            words={words}
            searching={Boolean(q)}
            onWords={setWords}
            onOpen={(mail) => go({ part: view.part, mail })}
          />
          <section className={`${styles.pane} ${styles.reading}`} aria-label="Mail">
            {conversation && drafts && templates ? (
              <Reading
                key={`${conversation.letters[0]?.id}-${round}`}
                accountId={accountId}
                conversation={conversation}
                contact={good.mail.contacts[conversation.person.email.toLowerCase()]}
                draft={open.find(({ answers }) =>
                  conversation.letters.some(({ id }) => id === answers),
                )}
                templates={templates}
                files={files.current}
                busy={sending !== null}
                onBack={() => go({ part: view.part })}
                onSaved={keepDraft}
                onSend={send}
                onChanged={() => {
                  reload();
                  refresh();
                }}
              />
            ) : view.mail ? (
              <>
                <div className={styles.bar}>
                  <button
                    type="button"
                    className={styles.glass}
                    aria-label="Nazad na Poštu"
                    onClick={() => go({ part: view.part })}
                  >
                    <Ph icon={phCaretLeft} size={20} />
                  </button>
                </div>
                <Nothing title="Mail nije među novijim">Potraži ga po imenu ili tekstu.</Nothing>
              </>
            ) : (
              <Nothing title="Izaberi mail">Ovdje se otvara cijeli razgovor.</Nothing>
            )}
          </section>
        </div>
      )}
      <div role="status" aria-live="polite">
        {(sending || toast) && (
          <div className={styles.toast}>
            {sending ? "Mail se šalje…" : toast?.text}
            {sending?.state === "waits" && (
              <button type="button" onClick={undo}>
                Poništi
              </button>
            )}
            {!sending && toast?.draft && (
              <button
                type="button"
                onClick={() => {
                  setToast(null);
                  go({ part: "nacrti" });
                }}
              >
                Otvori nacrte
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function Nothing({
  title,
  icon = phEnvelopeSimple,
  children,
}: {
  title: string;
  icon?: typeof phEnvelopeSimple;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.none}>
      <Ph icon={icon} size={36} />
      <b>{title}</b>
      {children}
    </div>
  );
}

function MailList({
  list,
  sent,
  current,
  words,
  searching,
  onWords,
  onOpen,
}: {
  list: readonly Conversation[];
  sent: boolean;
  current: string | undefined;
  words: string;
  searching: boolean;
  onWords: (words: string) => void;
  onOpen: (id: string) => void;
}) {
  const [all, setAll] = useState(false);
  const [address, setAddress] = useState("");
  const now = new Date();
  const waiting = list.filter((one) => one.waits);
  const addresses = [...new Set(list.map((one) => one.address))].sort();
  // Who searches looks through everything, answered or not.
  const from = sent || all || searching ? list : waiting;
  const shown = from.filter((one) => sent || !address || one.address === address);
  const days = Map.groupBy(shown, ({ at }) => {
    const day = recentDay(at, now, "bs", { heading: true });
    return day === "Danas" || day === "Jučer" ? day : "Ranije";
  });
  return (
    <section className={`${styles.pane} ${styles.listing}`} aria-label="Lista">
      <div className={styles.listHead}>
        <PanelSearch
          label="Traži u pošti"
          placeholder="Traži po imenu ili tekstu"
          value={words}
          onChange={onWords}
        />
        {!sent && (
          <fieldset className={panel.chips}>
            <legend className={panel.srOnly}>Koji mailovi</legend>
            <button type="button" aria-pressed={!all && !searching} onClick={() => setAll(false)}>
              Čeka odgovor<span>{waiting.length}</span>
            </button>
            <button type="button" aria-pressed={all || searching} onClick={() => setAll(true)}>
              Sve<span>{list.length}</span>
            </button>
            <label className={styles.address} data-on={address ? "" : undefined}>
              <span>{address ? address.split("@")[0] : "Sve adrese"}</span>
              <Ph icon={phCaretDown} size={14} />
              <select
                aria-label="Adresa na koju je stiglo"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              >
                <option value="">Sve adrese</option>
                {addresses.map((one) => (
                  <option key={one}>{one}</option>
                ))}
              </select>
            </label>
          </fieldset>
        )}
      </div>
      <div className={styles.list}>
        {[...days].map(([day, rows]) => (
          <section key={day} aria-label={day}>
            <h2 className={styles.day}>{day}</h2>
            <div className={styles.group}>
              {rows.map((one) => (
                <button
                  key={one.letters[0]?.id}
                  type="button"
                  className={styles.row}
                  data-unread={one.unread || undefined}
                  aria-current={one.id === current || undefined}
                  onClick={() => onOpen(one.id)}
                >
                  <i aria-hidden="true" />
                  <span className={styles.rowIn}>
                    <span>
                      <b>
                        {one.unread && <span className={panel.srOnly}>Novo: </span>}
                        {one.person.name}
                      </b>
                      <time dateTime={one.at}>
                        {day === "Ranije" ? shortDate(one.at) : clockTime(one.at)}
                        <Ph icon={phCaretRight} size={13} />
                      </time>
                    </span>
                    <em>{one.subject}</em>
                    <span className={styles.words}>{one.words}</span>
                    <span>
                      <small>{one.address}</small>
                      {one.answered && (
                        <small>
                          <Ph icon={phArrowBendUpLeft} size={14} />
                          Odgovoreno
                        </small>
                      )}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
        {!shown.length &&
          (searching ? (
            <Nothing title="Nema rezultata">Pokušaj s drugim imenom ili riječju.</Nothing>
          ) : sent ? (
            <Nothing title="Još ništa nije poslano">Odgovori će se pojaviti ovdje.</Nothing>
          ) : (
            <Nothing title={all ? "Nema mailova" : "Sve je odgovoreno"}>
              Novi mailovi će se pojaviti ovdje.
            </Nothing>
          ))}
      </div>
    </section>
  );
}

const people = (list: readonly Person[]) => list.map(({ email }) => email).join(", ");

function Reading({
  accountId,
  conversation,
  contact,
  draft,
  templates,
  files,
  busy: sending,
  onBack,
  onSaved,
  onSend,
  onChanged,
}: {
  accountId: string;
  conversation: Conversation;
  contact: Contact | undefined;
  draft: MailDraft | undefined;
  templates: readonly MailTemplate[];
  files: Map<string, File[]>;
  busy: boolean;
  onBack: () => void;
  onSaved: (id: string, draft: MailDraft | null) => void;
  onSend: (draft: MailDraft) => void;
  onChanged: () => void;
}) {
  const { letters, person, waits } = conversation;
  // The newest hundred of a long conversation; the server reads no more at once.
  const ids = letters
    .slice(-100)
    .map(({ id }) => id)
    .join(",");
  const whole = useAdminResource(
    accountId,
    `/api/admin/posta/razgovor?poruke=${ids}`,
    "letters",
    (value) => array<OpenLetter>(value),
  );
  // Opened means read: the dot in the list goes away with it.
  const unread = conversation.unread;
  const changed = useRef(onChanged);
  changed.current = onChanged;
  useEffect(() => {
    if (whole.data && unread) changed.current();
  }, [whole.data, unread]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const received = letters.filter(({ own }) => !own);
  const last = received.at(-1);
  async function mark() {
    setBusy(true);
    setError("");
    try {
      await responseData(
        await adminActorRequest(accountId)("/api/admin/posta", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            letters: received.slice(-100).map(({ id }) => id),
            waits: !waits,
          }),
        }),
      );
      onChanged();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  const now = new Date();
  return (
    <>
      <div className={styles.bar}>
        <button type="button" className={styles.glass} aria-label="Nazad na Poštu" onClick={onBack}>
          <Ph icon={phCaretLeft} size={20} />
        </button>
        {last && (
          <button
            type="button"
            className={styles.glass}
            data-go={waits ? undefined : ""}
            aria-label={waits ? "Označi kao riješeno" : "Vrati u „Čeka”"}
            disabled={busy}
            onClick={() => void mark()}
          >
            <Ph icon={phSealCheck} size={22} />
          </button>
        )}
      </div>
      <div className={styles.thread}>
        <div className={styles.threadHead}>
          <h2 className={styles.subject}>{conversation.subject}</h2>
          {last && (
            <button
              type="button"
              className={`${panel.quiet} ${panel.small} ${panel.wide}`}
              disabled={busy}
              onClick={() => void mark()}
            >
              {waits ? (
                <>
                  <Ph icon={phSealCheck} size={18} />
                  Riješeno
                </>
              ) : (
                "Vrati u „Čeka”"
              )}
            </button>
          )}
        </div>
        <div className={styles.person}>
          <PanelFace name={person.name} size={40} />
          <span>
            <b>{contact?.name ?? person.name}</b>
            <small>{contact?.about ?? "Nema nalog na AhiBizzu"}</small>
          </span>
          {contact && (
            <Link href={memberCardPath(contact.id)} prefetch={false} className={panel.link}>
              Otvori člana
              <Ph icon={phCaretRight} size={14} />
            </Link>
          )}
        </div>
        {error && (
          <p className={panel.error} role="alert">
            {error}
          </p>
        )}
        {letters.map((letter) => {
          const read = whole.data?.find(({ id }) => id === letter.id);
          const { text, quoted } = splitQuoted(read?.text ?? "");
          return (
            <article key={letter.id} className={styles.letter} data-own={letter.own || undefined}>
              <PanelFace name={letter.own ? "Ahi Bizz" : letter.from.name} size={40} />
              <div>
                <header>
                  <span>
                    <b>{letter.own ? "AhiBizz podrška" : letter.from.name}</b>
                    <small>
                      {letter.own ? "" : `${letter.from.email}, `}za {people(letter.to)}
                    </small>
                  </span>
                  <small>{happenedAt(letter.at, now)}</small>
                </header>
                {read ? (
                  <p>{text || quoted || "Mail nema teksta."}</p>
                ) : (
                  <p className={styles.waiting}>{letter.words}</p>
                )}
                {text && quoted && (
                  <details>
                    <summary>Prikaži raniji tekst</summary>
                    <p>{quoted}</p>
                  </details>
                )}
                {read?.attachments.map((file) => (
                  <div key={file.part} className={styles.held}>
                    <Ph icon={phImage} size={20} />
                    <span>
                      Prilog: {file.name}, {fileSize(file.size)}
                    </span>
                    <a
                      className={`${panel.quiet} ${panel.small}`}
                      href={`/api/admin/posta/prilog?poruka=${letter.id}&dio=${file.part}`}
                      download
                    >
                      Preuzmi
                    </a>
                  </div>
                ))}
              </div>
            </article>
          );
        })}
        {whole.error && <AdminState of={whole} />}
      </div>
      {last && isEmail(last.replyTo) && (
        <Answer
          accountId={accountId}
          start={
            draft ?? {
              id: "",
              to: last.replyTo,
              subject: answerSubject(conversation.subject).slice(0, mailLimits.subject),
              body: "",
              answers: last.id,
              updatedAt: "",
            }
          }
          from={answersFrom(conversation.address)}
          reader={person.email}
          known={contact ? { "ime na profilu": contact.name } : {}}
          templates={templates}
          files={files}
          busy={sending}
          onSaved={onSaved}
          onSend={onSend}
        />
      )}
    </>
  );
}

function Answer({
  accountId,
  start,
  from,
  reader,
  known,
  templates,
  files,
  busy,
  onSaved,
  onSend,
}: {
  accountId: string;
  start: MailDraft;
  from: string;
  /** Whose letter is on the screen: an answer that goes elsewhere says so. */
  reader: string;
  known: Record<string, string>;
  templates: readonly MailTemplate[];
  files: Map<string, File[]>;
  busy: boolean;
  onSaved: (id: string, draft: MailDraft | null) => void;
  onSend: (draft: MailDraft) => void;
}) {
  const [first] = useState(() => ({ ...start, id: start.id || requestKey() }));
  const { draft, change, hand, locked, failed } = useMailDraft(accountId, first, onSaved);
  const [chosen, setChosen] = useState(files.get(first.id) ?? []);
  const [sent, setSent] = useState(false);
  if (sent) return null;
  return (
    <div className={styles.answer}>
      <p className={styles.from}>
        Od: <b>AhiBizz podrška, {from}</b>
        {draft.to.toLowerCase() !== reader.toLowerCase() && (
          <>
            {" "}
            Za: <b>{draft.to}</b>
          </>
        )}
      </p>
      <MailWriter
        draft={draft}
        templates={templates}
        known={known}
        files={chosen}
        placeholder="Napiši odgovor ili izaberi šablon"
        failed={failed}
        locked={locked}
        busy={busy}
        onChange={change}
        onFiles={(list) => {
          files.set(first.id, list);
          setChosen(list);
        }}
        onSend={() =>
          hand((letter) => {
            setSent(true);
            onSend(letter);
          })
        }
      />
    </div>
  );
}

function NewLetter({
  accountId,
  view,
  draft: kept,
  templates,
  files,
  busy,
  onSaved,
  onSend,
  onClose,
}: {
  accountId: string;
  view: MailView;
  draft: MailDraft | undefined;
  templates: readonly MailTemplate[];
  files: Map<string, File[]>;
  busy: boolean;
  onSaved: (id: string, draft: MailDraft | null) => void;
  onSend: (draft: MailDraft) => void;
  onClose: () => void;
}) {
  const [first] = useState<MailDraft>(() => {
    const template = templates.find(({ id }) => id === view.template);
    return (
      kept ?? {
        id: view.fresh && view.fresh !== "1" ? view.fresh : requestKey(),
        to: "",
        subject: template?.subject ?? "",
        body: template?.body ?? "",
        answers: null,
        updatedAt: "",
      }
    );
  });
  const { draft, change, hand, locked, failed } = useMailDraft(accountId, first, onSaved);
  const [chosen, setChosen] = useState(files.get(first.id) ?? []);
  const [name, setName] = useState("");
  const given = useAdminResource(
    accountId,
    view.member && !kept ? `/api/admin/posta/primalac?clan=${view.member}` : null,
    "recipient",
    (value) => value as Person,
  );
  useEffect(() => {
    if (!given.data) return;
    setName(given.data.name);
    change({ to: given.data.email });
  }, [given.data, change]);
  return (
    <>
      <button type="button" className={`${panel.crumb} ${styles.crumb}`} onClick={onClose}>
        <Ph icon={phCaretLeft} size={16} />
        Pošta
      </button>
      <h1 className={`${panel.title} ${panel.wide}`} data-size="md">
        Novi mail
      </h1>
      {given.error && <AdminState of={given} />}
      <div className={styles.two}>
        <div className={styles.editor}>
          <MailWriter
            draft={draft}
            templates={templates}
            known={name ? { "ime na profilu": name } : {}}
            files={chosen}
            placeholder="Napiši mail ili izaberi šablon"
            failed={failed}
            locked={locked}
            busy={busy}
            onChange={change}
            onFiles={(list) => {
              files.set(first.id, list);
              setChosen(list);
            }}
            onSend={() => hand(onSend)}
            top={(go) => (
              <>
                <div className={styles.bar}>
                  <button
                    type="button"
                    className={styles.glass}
                    aria-label="Zatvori"
                    onClick={onClose}
                  >
                    <Ph icon={phX} size={20} />
                  </button>
                  <b>Novi mail</b>
                  {go}
                </div>
                <div className={styles.line}>
                  <span>Od</span>
                  <b>{supportAddress}</b>
                </div>
                <Recipient
                  accountId={accountId}
                  to={draft.to}
                  name={name}
                  onChoose={(person) => {
                    setName(person.name);
                    change({ to: person.email });
                  }}
                />
                <label className={styles.line}>
                  <span>Naslov</span>
                  <input
                    value={draft.subject}
                    maxLength={mailLimits.subject}
                    onChange={(event) => change({ subject: event.target.value })}
                  />
                </label>
              </>
            )}
          />
        </div>
        <div>
          <p className={styles.caption}>Ovako mail vidi primalac</p>
          <Preview subject={draft.subject} body={draft.body} />
        </div>
      </div>
    </>
  );
}

/** "Za": a member found by name, or any address written whole. */
function Recipient({
  accountId,
  to,
  name,
  onChoose,
}: {
  accountId: string;
  to: string;
  name: string;
  onChoose: (person: Person) => void;
}) {
  const [words, setWords] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const typed = setTimeout(() => setQ(words.trim()), 300);
    return () => clearTimeout(typed);
  }, [words]);
  const members = useAdminResource(
    accountId,
    q.length > 1 ? `/api/admin/clanovi?${memberViewQuery({ show: "svi", q, page: 1 })}` : null,
    "members",
    readMemberPage,
  );
  function choose(person: Person) {
    onChoose(person);
    setWords("");
    setQ("");
  }
  if (to)
    return (
      <div className={styles.line}>
        <span>Za</span>
        <span className={styles.who}>
          <PanelFace name={name || to} size={26} />
          <b>{name || to}</b>
          {name && <small className={panel.wide}>{to}</small>}
          <button
            type="button"
            aria-label="Promijeni primaoca"
            onClick={() => onChoose({ name: "", email: "" })}
          >
            <Ph icon={phX} size={14} />
          </button>
        </span>
      </div>
    );
  const typed = words.trim();
  const found = q.length > 1 ? (members.data?.rows.slice(0, 6) ?? []) : [];
  return (
    <div className={styles.recipient}>
      <label className={styles.line}>
        <span>Za</span>
        <input
          value={words}
          maxLength={254}
          placeholder="Ime člana ili email"
          autoComplete="off"
          autoCapitalize="none"
          inputMode="email"
          onChange={(event) => setWords(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            const only = found[0];
            if (isEmail(typed)) choose({ name: "", email: typed });
            else if (only && found.length === 1) choose(only);
          }}
          onBlur={() => {
            if (isEmail(typed)) choose({ name: "", email: typed });
          }}
        />
      </label>
      {found.length > 0 && (
        <ul>
          {found.map((member) => (
            <li key={member.id}>
              {/* Before the field loses its focus, which would take the typed words. */}
              <button
                type="button"
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(member)}
              >
                <PanelFace name={member.name} size={32} />
                <span>
                  <b>{member.name}</b>
                  <small>{member.email}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The letter in the frame every AhiBizz mail has (src/server/mail/layout.ts). */
function Preview({ subject, body }: { subject: string; body: string }) {
  return (
    <div className={styles.preview}>
      <div>
        {/* biome-ignore lint/performance/noImgElement: the same small picture the mail carries. */}
        <img src="/brand/email-wordmark.png" alt="AhiBizz" width={125} height={34} />
      </div>
      <div>
        <h2>
          <FieldWords plain text={subject.trim() || "Naslov maila"} />
        </h2>
        <p>
          <FieldWords plain text={body.trim() || "Tekst maila"} />
        </p>
      </div>
      <div>
        <b>AhiBizz podrška</b>
        <br />
        <u>{supportAddress}</u> <u>AhiBizz na webu</u>
      </div>
    </div>
  );
}

function Drafts({
  accountId,
  drafts,
  onOpen,
  onDeleted,
}: {
  accountId: string;
  drafts: readonly MailDraft[];
  onOpen: (draft: MailDraft) => void;
  onDeleted: (id: string) => void;
}) {
  const [error, setError] = useState("");
  const now = new Date();
  if (!drafts.length)
    return (
      <Nothing title="Nema nacrta" icon={phPencilSimple}>
        Što započneš pisati, čuva se ovdje samo od sebe.
      </Nothing>
    );
  async function remove(id: string) {
    setError("");
    try {
      await responseData(
        await adminActorRequest(accountId)(draftsPath, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        }),
      );
      onDeleted(id);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }
  return (
    <>
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      <div className={panel.list}>
        {drafts.map((draft) => (
          <div key={draft.id} className={panel.item}>
            <button type="button" className={styles.draft} onClick={() => onOpen(draft)}>
              <b>{draft.to || "Bez primaoca"}</b>
              <span>
                {draft.subject || "Bez naslova"} · {happenedAt(draft.updatedAt, now)}
              </span>
            </button>
            <button
              type="button"
              className={panel.round}
              aria-label={`Obriši nacrt: ${draft.subject || draft.to || "bez naslova"}`}
              onClick={() => void remove(draft.id)}
            >
              <Ph icon={phTrash} size={18} />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
