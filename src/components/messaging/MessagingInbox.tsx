"use client";

import Link from "next/link";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  pulledIn,
  showInboxThreads,
  type UnreadSnapshot,
  unreadArrival,
  watchInbox,
} from "../../lib/arrivals";
import { localDate, recentDay } from "../../lib/display-date";
import type { Locale } from "../../lib/i18n/locales";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import {
  type ChatConversation,
  type ChatMessage,
  type ChatThread,
  type ChatThreadPage,
  conversationReadThrough,
  type MessageContact,
  type MessageInbox,
  type MessageTarget,
  messageIdentifier,
  messageImagePath,
  messageLink,
  messageReceipts,
  messageSearchLimit,
  normalizeMessageBody,
  normalizeMessageSearch,
  normalizeMessageText,
  readChatConversation,
  readChatReceipt,
  readChatThreadPage,
  readMessageRequestStatus,
  startingInbox,
} from "../../lib/messaging";
import {
  type MessagingRequest,
  MessagingRequestError,
  messageContactName,
  messageContactRefusal,
  messagingError,
  messagingRequest,
  messagingWrite,
  uploadMessageImage,
} from "../../lib/messaging-client";
import {
  messagingAccessDenied,
  messagingCommandNeedsRecovery,
} from "../../lib/messaging-command-state";
import {
  browserMessagingRecoveryStore,
  type MessagingIntent as Intent,
  type MessagingRecoveryStore,
  MessagingStorageError,
} from "../../lib/messaging-recovery-storage";
import { riseMs } from "../../lib/motion";
import { type PullRefreshDetail, pullRefreshEvent, pullSettleMs } from "../../lib/pull-to-refresh";
import { reportUrl } from "../../lib/support-requests";
import { timeoutSignal } from "../../lib/timeout-signal";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { EmptySwap } from "../ui/EmptySwap";
import { SkeletonSwap } from "../ui/SkeletonSwap";
import { Spinner } from "../ui/Spinner";
import { useBanner } from "../ui/Toast";
import { useHistoryLayer } from "../ui/useHistoryLayer";
import { HeaderBell } from "./HeaderBell";
import { type MessagePhoto, MessagePhotoViewer } from "./MessagePhotoViewer";
import { fitMessagePicture, messagePictureAllowed } from "./message-picture";
import styles from "./messaging.module.css";

const messageZone = "Europe/Sarajevo";
const messageTime = new Intl.DateTimeFormat("bs-BA", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: messageZone,
});
const messageDate = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: messageZone,
});
type MailboxFilters = { query: string; unreadOnly: boolean };
const baseFilters: MailboxFilters = { query: "", unreadOnly: false };

function listKey(inbox: MessageInbox, page: number, { query, unreadOnly }: MailboxFilters) {
  return `${inbox}:${page}:${unreadOnly ? "unread" : "all"}:${query}`;
}
function listPath(inbox: MessageInbox, page: number, { query, unreadOnly }: MailboxFilters) {
  const params = new URLSearchParams({ inbox, page: String(page) });
  if (query) params.set("q", query);
  if (unreadOnly) params.set("unread", "1");
  return `threads?${params}`;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("bs");
}
function messageDayLabel(value: Date, locale: Locale) {
  return localDate(value, locale);
}
/** The line over the messages of a day: "Danas", "Jučer", otherwise the date. */
function dayHeading(value: Date, today: Date, locale: Locale) {
  return recentDay(value, today, locale, { heading: true, timeZone: messageZone });
}
/** As short as it can be told in a list: the time today, "jučer", the weekday, then the date. */
function previewDate(value: Date, today: Date, locale: Locale) {
  return messageDate.format(value) === messageDate.format(today)
    ? messageTime.format(value)
    : recentDay(value, today, locale, { timeZone: messageZone });
}
/** "2 nove poruke": Bosnian counts in three forms. */
function newMessagesText(count: number) {
  return bosnianForm(
    count,
    msg("{count} nova poruka"),
    msg("{count} nove poruke"),
    msg("{count} novih poruka"),
  );
}

/** What an owner can send with one press: thanks, and the ways to the business's own page. */
function quickReplies(businessId: string) {
  const page = `${typeof window === "undefined" ? "" : window.location.origin}/djelatnosti/${businessId}`;
  return [
    {
      label: msg("Hvala"),
      text: msg("Hvala na poruci, javljamo se uskoro."),
      vars: { link: page },
    },
    {
      label: msg("Radno vrijeme"),
      text: msg("Radno vrijeme je na našem profilu: {link}"),
      vars: { link: page },
    },
    {
      label: msg("Lokacija"),
      text: msg("Do nas vode uputstva: {link}"),
      vars: { link: `${page}/uputstva` },
    },
  ];
}

function threadContext(thread: ChatThread) {
  if (thread.kind === "person") return msg("Lični razgovor");
  return thread.inbox === "business" ? msg("Upit za djelatnost") : msg("Djelatnost");
}
/** The other side by the name the conversation shows: a customer after the business's own name. */
function peerName(thread: ChatThread) {
  return thread.inbox === "business"
    ? (thread.title.split(" · ").at(-1) ?? thread.title)
    : thread.title;
}
/** The photo chosen for the next message: shown before it is sent, and gone once it is. */
type Attachment = {
  thread: string;
  blob: Blob;
  url: string;
  status: "ready" | "sending" | "failed";
  /** The name the server gave the upload; a new try of the message does not upload again. */
  imageId: string | null;
  /** Why it was not sent, when the reason lies with the photo itself. */
  problem: string | null;
};
function ThreadAvatar({ thread }: { thread?: ChatThread }) {
  return (
    <span className={styles.avatar} data-kind={thread?.kind} aria-hidden="true">
      {thread?.kind === "business" ? (
        <Icon name="shop" />
      ) : thread?.title ? (
        initials(thread.title)
      ) : (
        <Icon name="message" />
      )}
    </span>
  );
}
/**
 * What a person sees who may not write: the way to ask, that she has asked, or that no new
 * messages are taken. The request carries no text. Without a name the general sentence is used.
 */
function ContactNotice({
  state,
  name,
  busy,
  onAsk,
}: {
  state: MessageContact;
  name?: string;
  busy: boolean;
  onAsk: () => void;
}) {
  const { t } = useI18n();
  if (state === "closed")
    return <p className={styles.contactClosed}>{t("Ova osoba ne prima nove poruke.")}</p>;
  if (state === "requested")
    return (
      <p className={styles.contactSent} role="status" data-success="">
        <span className={styles.contactMark} data-success-ring="" aria-hidden="true">
          <span className={styles.contactCheck} data-success-check="">
            <Icon name="check" />
          </span>
        </span>
        {t("Zahtjev je poslan.")}
      </p>
    );
  return (
    <div className={styles.contactAsk}>
      <p className={styles.contactLead}>
        {name
          ? t("{name} prima poruke samo od osoba koje dopusti.", { name })
          : t("Ova osoba prima poruke samo od osoba koje dopusti.")}
      </p>
      <button type="button" className={styles.contactButton} disabled={busy} onClick={onAsk}>
        {t("Pošalji zahtjev")}
      </button>
      <small className={styles.contactNote}>
        {name
          ? t("Zahtjev ne nosi tekst. Pisati možeš kad ga {name} prihvati.", { name })
          : t("Zahtjev ne nosi tekst. Pisati možeš kad ga osoba prihvati.")}
      </small>
    </div>
  );
}
function mergeMessages(previous: ChatMessage[], incoming: ChatMessage[]) {
  const messages = new Map(previous.map((message) => [message.sequence, message]));
  for (const message of incoming) {
    const prior = messages.get(message.sequence);
    if (
      prior &&
      (prior.id !== message.id || prior.body !== message.body || prior.from !== message.from)
    )
      throw new Error("invalid_message_history");
    messages.set(message.sequence, message);
  }
  return [...messages.values()].sort((a, b) => a.sequence - b.sequence);
}

/** How long a read of the list or of a conversation may take before it is offered again. */
const messagingReadTimeoutMs = 15_000;

export function MessagingInbox({
  active = true,
  preview = false,
  request = messagingRequest,
  initialTarget,
  initialBusinessThread,
  heading = true,
  onSimulateReply,
  expectedAccountId,
  recoveryStore,
}: {
  active?: boolean;
  preview?: boolean;
  request?: MessagingRequest;
  initialTarget?: MessageTarget;
  initialBusinessThread?: string;
  heading?: boolean;
  onSimulateReply?: (threadId: string) => void | Promise<void>;
  expectedAccountId?: string;
  /** Only isolated fixtures inject this; live persistence is bound to the signed account. */
  recoveryStore?: MessagingRecoveryStore;
}) {
  const { t, locale } = useI18n();
  const [inbox, setInbox] = useState<MessageInbox>("personal");
  // Unread customer messages wait under "Moje djelatnosti" while another pill is shown.
  const [businessWaiting, setBusinessWaiting] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  // On a phone the search field waits behind the round button (prototype v5, Poruke).
  const [searchOpen, setSearchOpen] = useState(false);
  const [filters, setFilters] = useState(baseFilters);
  const [showSafetyTip, setShowSafetyTip] = useState(false);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [listReady, setListReady] = useState(false);
  const [loading, setLoading] = useState(false);
  // The list read failed (or took longer than the time limit): the error offers a new try.
  const [listFailed, setListFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  // The other side's "writing…" dots, and when this side last told the server it is writing.
  const [peerTyping, setPeerTyping] = useState(false);
  const typingSent = useRef(0);
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [reading, setReading] = useState(false);
  const [older, setOlder] = useState(false);
  const [draft, setDraft] = useState("");
  // The photo for the next message of the open conversation. It lives in this screen's memory
  // only; nothing of it is kept on the device.
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const attachmentRef = useRef<Attachment | null>(null);
  const filePicker = useRef<HTMLInputElement | null>(null);
  const composerField = useRef<HTMLTextAreaElement | null>(null);
  // One photo of the open conversation shown whole; the phone's back closes it.
  const [openPhoto, showPhoto, hidePhoto] = useHistoryLayer("ahiMessagePhoto", (value) => {
    const row = value as { thread?: unknown; image?: unknown } | null;
    return row &&
      typeof row === "object" &&
      messageIdentifier(row.thread) &&
      messageIdentifier(row.image)
      ? { thread: row.thread, image: row.image }
      : null;
  });
  const newFrom = useRef<{ id: string; after: number } | null>(null);
  const [busy, setBusy] = useState(false);
  // A person I have no conversation with and may not write to: shown in place of a conversation.
  const [gate, setGate] = useState<{
    personId: string;
    state: MessageContact;
    /** As the refusal gave it; without it the general sentences are shown. */
    name?: string;
  } | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState<Intent | null>(null);
  const [error, setError] = useState("");
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [authorityVerified, setAuthorityVerified] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [storageWarning, setStorageWarning] = useState("");
  // Conversations listed when a pull began: rows that arrive with it rise after the list settles.
  const [pullBefore, setPullBefore] = useState<ReadonlySet<string> | null>(null);
  const banner = useBanner();
  const store = useMemo(
    () =>
      recoveryStore ??
      (!preview && request === messagingRequest && messageIdentifier(expectedAccountId)
        ? browserMessagingRecoveryStore(expectedAccountId)
        : null),
    [recoveryStore, preview, request, expectedAccountId],
  );
  const restored = useRef(false);
  // Once per visit the screen may move to the business inbox by itself; any choice of hers ends that.
  const autoInbox = useRef<"waiting" | "probing" | "done">("waiting");
  const pendingInbox = useRef<MessageInbox>("personal");
  const alive = useRef(false);
  const scope = useRef(0);
  const listRevision = useRef(0);
  const conversationRevision = useRef(0);
  const appliedRevision = useRef(0);
  const writing = useRef(false);
  const pendingRef = useRef<Intent | null>(null);
  const selection = useRef<string | null>(null);
  const view = useRef({ inbox, page, ...filters });
  const enabled = useRef(active);
  const listCache = useRef(new Map<string, ChatThreadPage>());
  const conversationCache = useRef(new Map<string, ChatConversation>());
  const draftCache = useRef(new Map<string, string>());
  const draftRevisions = useRef(new Map<string, string | null>());
  const unpersistedDrafts = useRef(new Set<string>());
  const handledTarget = useRef("");
  const controllers = useRef(new Set<AbortController>());
  const listController = useRef<AbortController | null>(null);
  const previousTransport = useRef({ request, preview, expectedAccountId });
  const scroll = useRef<HTMLDivElement | null>(null);
  const inboxSearch = useRef<HTMLInputElement | null>(null);
  const chatHeader = useRef<HTMLElement | null>(null);
  const restoreRowFocus = useRef<HTMLButtonElement | null>(null);
  const focusAfterSelection = useRef<"chat" | "list" | null>(null);
  const previousLast = useRef<string | null>(null);
  // Bubbles that arrived while this conversation was open grow in; its history and older pages do not.
  const bubbles = useRef<{ thread: string; last: number; fresh: Set<string> } | null>(null);
  // Unread counts at the last read of this list: what grew since is announced from the top.
  const unreadSeen = useRef<UnreadSnapshot | null>(null);
  const listedIds = useRef<string[]>([]);
  // The rows rise once when a list first appears. After that rise the list is "settled": a poll
  // that moves a conversation to the top re-inserts rows, and they must not rise again.
  const threadList = useRef<HTMLDivElement>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  view.current = { inbox, page, ...filters };
  enabled.current = active;
  const usable = messageIdentifier(expectedAccountId) && !(preview && request === messagingRequest);
  const scopedRequest = useCallback<MessagingRequest>(
    (path, options = {}) => {
      const headers = new Headers(options.headers);
      if (!messageIdentifier(expectedAccountId))
        return Promise.reject(new MessagingRequestError(401, "ACCOUNT_IDENTITY_CHANGED"));
      headers.set("X-AhiBizz-Account-ID", expectedAccountId);
      return request(path, { ...options, headers });
    },
    [expectedAccountId, request],
  );

  const putAttachment = useCallback((next: Attachment | null) => {
    const previous = attachmentRef.current;
    if (previous && previous.url !== next?.url) URL.revokeObjectURL(previous.url);
    attachmentRef.current = next;
    setAttachment(next);
  }, []);
  // The chosen photo belongs to the conversation it was chosen in, and goes with this screen.
  useEffect(() => {
    if (attachmentRef.current && attachmentRef.current.thread !== selected) putAttachment(null);
  }, [selected, putAttachment]);
  useEffect(
    () => () => {
      if (attachmentRef.current) URL.revokeObjectURL(attachmentRef.current.url);
      attachmentRef.current = null;
    },
    [],
  );
  const clearPrivate = useCallback((resetTarget = false, preserveRecovery = false) => {
    const command = pendingRef.current;
    // A denied concurrent read cannot prove that a dispatched first write did not commit.
    const recovery =
      preserveRecovery && command && (command.uncertain || command.receipt || writing.current)
        ? { ...command, uncertain: true }
        : null;
    scope.current++;
    for (const controller of controllers.current) controller.abort();
    controllers.current.clear();
    listCache.current.clear();
    conversationCache.current.clear();
    draftCache.current.clear();
    draftRevisions.current.clear();
    unpersistedDrafts.current.clear();
    restored.current = false;
    setAuthorityVerified(false);
    setRecoveryReady(false);
    selection.current = null;
    pendingRef.current = recovery;
    writing.current = false;
    if (resetTarget) handledTarget.current = "";
    setSelected(null);
    setGate(null);
    setAsking(false);
    setSearch("");
    setFilters(baseFilters);
    setPage(1);
    setConversation(null);
    setThreads([]);
    setHasMore(false);
    setListReady(false);
    setDraft("");
    setPending(recovery);
    setBusy(false);
    setLoading(false);
    setReading(false);
    setOlder(false);
    setRequiresLogin(false);
  }, []);
  const fail = useCallback(
    (failure: unknown) => {
      if (failure instanceof MessagingRequestError && [401, 403, 404].includes(failure.status)) {
        if (failure.status === 404) {
          try {
            store?.clearSelection(selection.current);
          } catch {
            /* Private view still clears. */
          }
        }
        clearPrivate(false, true);
        if (failure.status !== 404) setRequiresLogin(true);
      }
      setError(
        failure instanceof MessagingStorageError
          ? t("Nacrt se ne može sačuvati na uređaju. Oslobodi prostor pa pokušaj ponovo.")
          : t(messagingError(failure)),
      );
    },
    [clearPrivate, store, t],
  );
  const updateThread = useCallback((thread: ChatThread) => {
    const update = (items: ChatThread[], unreadOnly: boolean) =>
      items.flatMap((item) =>
        item.id !== thread.id ? [item] : unreadOnly && !thread.unreadCount ? [] : [thread],
      );
    for (const [key, value] of listCache.current) {
      listCache.current.set(key, {
        ...value,
        items: update(value.items, key.split(":", 3)[2] === "unread"),
      });
    }
    setThreads((items) => update(items, view.current.unreadOnly));
  }, []);

  const loadList = useCallback(
    async (
      selectedInbox: MessageInbox,
      selectedPage: number,
      quiet = false,
      criteria: MailboxFilters = view.current,
    ) => {
      if (!usable) {
        setError(t("Pregled poruka trenutno nije dostupan."));
        return;
      }
      // A background refresh leaves a read in flight alone: aborting it every 10 s would keep a
      // hanging read from ever reaching its time limit and "Pokušaj ponovo".
      if (quiet && listController.current) return;
      const generation = scope.current,
        ticket = ++listRevision.current;
      const key = listKey(selectedInbox, selectedPage, criteria),
        cached = listCache.current.get(key);
      if (!quiet) {
        setThreads(cached?.items ?? []);
        setHasMore(cached?.hasMore ?? false);
        setListReady(Boolean(cached));
        setLoading(true);
      }
      listController.current?.abort();
      const controller = new AbortController();
      listController.current = controller;
      controllers.current.add(controller);
      // A read that hangs ends as a failure with "Pokušaj ponovo", never as endless loading.
      const timed = timeoutSignal(controller.signal, messagingReadTimeoutMs);
      if (!quiet) setListFailed(false);
      try {
        const value = readChatThreadPage(
          await scopedRequest(listPath(selectedInbox, selectedPage, criteria), {
            signal: timed.signal,
          }),
        );
        if (
          value.page !== selectedPage ||
          value.items.some((thread) => thread.inbox !== selectedInbox)
        )
          throw new Error("invalid_message_inbox");
        if (
          !alive.current ||
          controller.signal.aborted ||
          scope.current !== generation ||
          ticket !== listRevision.current
        )
          return;
        if (!criteria.query) listCache.current.set(key, value);
        setListFailed(false);
        setAuthorityVerified(true);
        setRequiresLogin(false);
        const current = view.current;
        if (listKey(current.inbox, current.page, current) === key) {
          setThreads(value.items);
          setHasMore(value.hasMore);
          setListReady(true);
        }
      } catch (failure) {
        if (
          alive.current &&
          scope.current === generation &&
          (messagingAccessDenied(failure) ||
            (!controller.signal.aborted && ticket === listRevision.current))
        ) {
          fail(failure);
          if (!messagingAccessDenied(failure)) setListFailed(true);
        }
      } finally {
        timed.clear();
        if (listController.current === controller) listController.current = null;
        controllers.current.delete(controller);
        if (alive.current && scope.current === generation && ticket === listRevision.current)
          setLoading(false);
      }
    },
    [fail, scopedRequest, usable, t],
  );

  const loadConversation = useCallback(
    async (
      id: string,
      before?: number,
      acknowledge = true,
      expectedInbox?: MessageInbox,
    ): Promise<ChatConversation | null> => {
      if (!usable) return null;
      const generation = scope.current,
        ticket = ++conversationRevision.current;
      const controller = new AbortController();
      controllers.current.add(controller);
      if (before) setOlder(true);
      else if (!conversationCache.current.has(id)) setReading(true);
      const timed = timeoutSignal(controller.signal, messagingReadTimeoutMs);
      try {
        const value = readChatConversation(
          await scopedRequest(`threads/${id}${before ? `?before=${before}` : ""}`, {
            signal: timed.signal,
          }),
        );
        timed.clear();
        const readThrough = conversationReadThrough(value, before);
        if (
          value.thread.id !== id ||
          (expectedInbox !== undefined && value.thread.inbox !== expectedInbox) ||
          (before !== undefined && value.items.some((message) => message.sequence >= before))
        )
          throw new Error("invalid_message_conversation");
        if (
          !alive.current ||
          controller.signal.aborted ||
          scope.current !== generation ||
          selection.current !== id
        )
          return null;
        const cached = conversationCache.current.get(id);
        const newerMetadata =
          ticket >= appliedRevision.current &&
          (!cached || value.thread.latestSequence >= cached.thread.latestSequence);
        const next: ChatConversation = {
          thread: newerMetadata ? value.thread : (cached?.thread ?? value.thread),
          items: mergeMessages(cached?.items ?? [], value.items),
          hasMore: before
            ? value.hasMore
            : cached &&
                (cached.items[0]?.sequence ?? Infinity) < (value.items[0]?.sequence ?? Infinity)
              ? cached.hasMore
              : value.hasMore,
        };
        if (newerMetadata) appliedRevision.current = ticket;
        conversationCache.current.set(id, next);
        const draftKey = `${next.thread.inbox}:${id}`;
        if (!draftCache.current.has(draftKey)) {
          let saved = "";
          try {
            const value = store?.readDraftState(id, next.thread.inbox);
            saved = value?.text ?? "";
            draftRevisions.current.set(draftKey, value?.key ?? null);
          } catch {
            setStorageWarning(t("Nacrt se trenutno čuva samo dok je aplikacija otvorena."));
          }
          draftCache.current.set(draftKey, saved);
        }
        setDraft(draftCache.current.get(draftKey) ?? "");
        setConversation(next);
        updateThread(next.thread);
        setReading(false);
        if (
          acknowledge &&
          readThrough !== null &&
          enabled.current &&
          document.visibilityState === "visible" &&
          next.thread.unreadCount > 0
        ) {
          const result = await scopedRequest(
            `threads/${id}/read`,
            messagingWrite({ throughSequence: readThrough }),
          );
          if (
            !Number.isInteger(result.readSequence) ||
            (result.readSequence as number) < readThrough
          )
            throw new Error("unconfirmed_message_read");
          if (!alive.current || scope.current !== generation || selection.current !== id)
            return next;
          const current = conversationCache.current.get(id);
          if (current && (result.readSequence as number) <= current.thread.latestSequence) {
            const readSequence = Math.max(
              current.thread.readSequence,
              result.readSequence as number,
            );
            const marked = {
              ...current,
              thread: {
                ...current.thread,
                readSequence,
                unreadCount: current.items.filter(
                  (message) => message.from === "peer" && message.sequence > readSequence,
                ).length,
              },
            };
            conversationCache.current.set(id, marked);
            setConversation(marked);
            updateThread(marked.thread);
            const currentView = view.current;
            if (currentView.unreadOnly) void loadList(currentView.inbox, currentView.page, true);
            return marked;
          }
        }
        return next;
      } catch (failure) {
        if (
          alive.current &&
          scope.current === generation &&
          (messagingAccessDenied(failure) ||
            (!controller.signal.aborted && selection.current === id))
        )
          fail(failure);
        return null;
      } finally {
        timed.clear();
        controllers.current.delete(controller);
        if (alive.current && scope.current === generation) {
          if (before) setOlder(false);
          else setReading(false);
        }
      }
    },
    [fail, loadList, scopedRequest, updateThread, usable, store, t],
  );

  const commit = useCallback(
    async (intent: Intent) => {
      if (!usable || writing.current) return;
      const generation = scope.current;
      const commandInbox =
        pendingRef.current?.key === intent.key ? pendingInbox.current : view.current.inbox;
      if (store && (!authorityVerified || !recoveryReady)) {
        // Explicit recovery after reauthentication first rechecks this exact actor.
        // It never replays a command merely because a background request succeeded.
        if (pendingRef.current?.key !== intent.key) return;
        writing.current = true;
        setBusy(true);
        try {
          const authority = readChatThreadPage(
            await scopedRequest(`threads?inbox=${commandInbox}&page=1`),
          );
          if (
            authority.page !== 1 ||
            authority.items.some((thread) => thread.inbox !== commandInbox)
          )
            throw Error("invalid_message_inbox");
          if (!alive.current || scope.current !== generation) return;
          restored.current = true;
          setAuthorityVerified(true);
          setRecoveryReady(true);
          setRequiresLogin(false);
        } catch (failure) {
          if (alive.current && scope.current === generation) fail(failure);
          return;
        } finally {
          if (alive.current && scope.current === generation) {
            writing.current = false;
            setBusy(false);
          }
        }
      }
      // Persist before dispatch: closing the app during POST must retain the same command key.
      try {
        const existing = store?.readPending();
        if (existing && existing.intent.key !== intent.key && !pendingRef.current) {
          pendingRef.current = existing.intent;
          pendingInbox.current = existing.inbox;
          setPending(existing.intent);
          return;
        }
        const durable = store?.savePending({ ...intent, uncertain: true }, commandInbox);
        if (durable?.receipt) intent = { ...intent, receipt: durable.receipt };
      } catch (failure) {
        fail(failure);
        return;
      }
      pendingInbox.current = commandInbox;
      writing.current = true;
      setBusy(true);
      setError("");
      setGate(null);
      pendingRef.current = intent;
      setPending(intent);
      try {
        const receipt =
          intent.receipt ??
          readChatReceipt(
            (await scopedRequest(intent.path, messagingWrite(intent.body, intent.key))).receipt,
          );
        if (
          (intent.threadId && receipt.threadId !== intent.threadId) ||
          (intent.action === "send" ? receipt.messageId === null : receipt.messageId !== null)
        )
          throw new Error("unconfirmed_message_action");
        if (!alive.current || scope.current !== generation) return;
        const acknowledged = { ...intent, receipt };
        // The earlier unknown journal is already sufficient if this write fails.
        pendingRef.current = acknowledged;
        setPending(acknowledged);
        store?.savePending(acknowledged, commandInbox);
        if (intent.action === "open" && selection.current !== receipt.threadId)
          setDraft(draftCache.current.get(`${commandInbox}:${receipt.threadId}`) ?? "");
        selection.current = receipt.threadId;
        setSelected(receipt.threadId);
        const fresh = await loadConversation(receipt.threadId, undefined, false);
        if (!fresh || !alive.current || scope.current !== generation) return;
        if (
          intent.target &&
          (fresh.thread.kind !== intent.target.kind ||
            fresh.thread.targetId !== intent.target.targetId)
        )
          throw new Error("unconfirmed_message_target");
        if (
          intent.action === "send" &&
          receipt.sequence &&
          fresh.thread.latestSequence < receipt.sequence
        )
          throw new Error("unconfirmed_message_action");
        if (intent.action === "send") {
          // Clear only the matching sent draft before removing recovery, avoiding a crash gap.
          const remaining =
            store?.clearSentDraft(
              receipt.threadId,
              fresh.thread.inbox,
              intent.body.body as string,
              intent.key,
            ) ?? "";
          draftCache.current.set(`${fresh.thread.inbox}:${receipt.threadId}`, remaining);
          draftRevisions.current.set(
            `${fresh.thread.inbox}:${receipt.threadId}`,
            store?.readDraftState(receipt.threadId, fresh.thread.inbox).key ?? null,
          );
          if (selection.current === receipt.threadId) setDraft(remaining);
        }
        store?.completePending(intent.key, receipt);
        // The photo went with this message.
        if (
          intent.action === "send" &&
          intent.body.imageId !== undefined &&
          attachmentRef.current?.imageId === intent.body.imageId
        )
          putAttachment(null);
        const nextPending = store?.readPending() ?? null;
        pendingRef.current = nextPending?.intent ?? null;
        pendingInbox.current = nextPending?.inbox ?? fresh.thread.inbox;
        setPending(nextPending?.intent ?? null);
        setRequiresLogin(false);
        setInbox(fresh.thread.inbox);
        setPage(1);
        view.current = { ...view.current, inbox: fresh.thread.inbox, page: 1 };
        await loadList(fresh.thread.inbox, 1, true);
        if (!alive.current || scope.current !== generation) return;
        if (enabled.current && document.visibilityState === "visible")
          await loadConversation(receipt.threadId);
      } catch (failure) {
        if (!alive.current || scope.current !== generation) return;
        const command = pendingRef.current?.key === intent.key ? pendingRef.current : intent;
        const chosen = attachmentRef.current;
        if (
          intent.action === "send" &&
          intent.body.imageId !== undefined &&
          chosen?.imageId === intent.body.imageId
        )
          // The photo stays for a new try. One the server no longer holds is uploaded again
          // then; while the outcome is unknown, the check of the request decides first.
          putAttachment({
            ...chosen,
            status: messagingCommandNeedsRecovery(command, failure) ? "ready" : "failed",
            imageId:
              failure instanceof MessagingRequestError &&
              failure.code === "MESSAGE_IMAGE_UNAVAILABLE"
                ? null
                : chosen.imageId,
            problem: null,
          });
        if (messagingCommandNeedsRecovery(command, failure)) {
          const recovery = { ...command, uncertain: true };
          pendingRef.current = recovery;
          setPending(recovery);
        } else {
          try {
            store?.clearPending(intent.key);
            const next = store?.readPending() ?? null;
            pendingRef.current = next?.intent ?? null;
            pendingInbox.current = next?.inbox ?? commandInbox;
            setPending(next?.intent ?? null);
          } catch (storageFailure) {
            const recovery = { ...command, uncertain: true };
            pendingRef.current = recovery;
            setPending(recovery);
            fail(storageFailure);
            return;
          }
        }
        // Her own choice of who may write is not an error: show the way to ask instead.
        const refusal = messagingCommandNeedsRecovery(command, failure)
          ? null
          : messageContactRefusal(failure);
        if (refusal && intent.action === "open" && intent.target?.kind === "person") {
          const name = messageContactName(failure);
          setGate({ personId: intent.target.targetId, state: refusal, ...(name ? { name } : {}) });
          return;
        }
        if (refusal && intent.action === "send" && intent.threadId) {
          void loadConversation(intent.threadId, undefined, false);
          return;
        }
        fail(failure);
      } finally {
        if (alive.current && scope.current === generation) {
          writing.current = false;
          setBusy(false);
        }
      }
    },
    [
      fail,
      loadConversation,
      loadList,
      putAttachment,
      scopedRequest,
      usable,
      store,
      authorityVerified,
      recoveryReady,
    ],
  );

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      scope.current++;
      for (const controller of controllers.current) controller.abort();
    };
  }, []);
  useEffect(() => {
    if (
      previousTransport.current.request !== request ||
      previousTransport.current.preview !== preview ||
      previousTransport.current.expectedAccountId !== expectedAccountId
    ) {
      previousTransport.current = { request, preview, expectedAccountId };
      autoInbox.current = "waiting";
      clearPrivate(true);
      setError("");
    }
  }, [clearPrivate, request, preview, expectedAccountId]);
  useEffect(() => {
    if (!active || !authorityVerified || restored.current) return;
    restored.current = true;
    try {
      const saved = store?.readPending();
      if (saved) {
        pendingRef.current = saved.intent;
        pendingInbox.current = saved.inbox;
        setPending(saved.intent);
        setInbox(saved.inbox);
        view.current = { ...view.current, inbox: saved.inbox, page: 1 };
      } else {
        const last = store?.readSelection();
        if (last && !initialTarget && !initialBusinessThread) {
          setInbox(last.inbox);
          view.current = { ...view.current, inbox: last.inbox, page: 1 };
          selection.current = last.threadId;
          setSelected(last.threadId);
          void loadConversation(last.threadId);
        }
      }
      setRecoveryReady(true);
    } catch {
      setStorageWarning(
        t("Nacrt se ne može sačuvati na uređaju. Oslobodi prostor pa osvježi stranicu."),
      );
    }
  }, [active, authorityVerified, store, initialTarget, initialBusinessThread, loadConversation, t]);
  useEffect(() => {
    if (!store) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === store.logoutKey) {
        clearPrivate(true);
        setRequiresLogin(true);
        setError(t("Prijavi se ponovo."));
        return;
      }
      if (
        !event.key?.startsWith(`${store.prefix}draft.`) ||
        !authorityVerified ||
        !restored.current ||
        writing.current ||
        pendingRef.current
      )
        return;
      for (const key of draftCache.current.keys()) {
        if (unpersistedDrafts.current.has(key)) continue;
        const [selectedInbox, id] = key.split(":");
        if ((selectedInbox !== "personal" && selectedInbox !== "business") || !id) continue;
        try {
          const value = store.readDraftState(id, selectedInbox);
          draftCache.current.set(key, value.text);
          draftRevisions.current.set(key, value.key);
          if (selection.current === id) setDraft(value.text);
        } catch {
          /* Never replace a local draft when storage is unavailable. */
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [clearPrivate, store, authorityVerified, t]);
  useEffect(() => {
    if (active) void loadList(inbox, page, false, filters);
    return () => {
      listController.current?.abort();
    };
  }, [active, filters, inbox, loadList, page]);
  useEffect(() => {
    if (!active) for (const controller of controllers.current) controller.abort();
  }, [active]);
  useEffect(() => {
    const debounce = window.setTimeout(() => {
      let query = "";
      try {
        query = normalizeMessageSearch(search.trim());
      } catch {
        // The controlled input normally permits only a bounded, single-line query.
        return;
      }
      if (query === view.current.query) return;
      setPage(1);
      setFilters((current) => ({ ...current, query }));
    }, 220);
    return () => window.clearTimeout(debounce);
  }, [search]);
  useEffect(() => {
    if (preview) return;
    try {
      setShowSafetyTip(sessionStorage.getItem("ahibizz.messages.safety-dismissed") !== "1");
    } catch {
      setShowSafetyTip(true);
    }
  }, [preview]);
  useEffect(() => {
    if (
      !active ||
      !authorityVerified ||
      !recoveryReady ||
      !listReady ||
      autoInbox.current !== "waiting"
    )
      return;
    const personal = listCache.current.get(listKey("personal", 1, baseFilters));
    if (!personal) return;
    const current = view.current;
    // The check runs once per visit. It only marks "Moje djelatnosti" when something waits
    // there; it moves the screen only when nothing else was asked for and "Lično" is quiet.
    const mayMove = !(
      initialTarget ||
      initialBusinessThread ||
      pendingRef.current ||
      selection.current ||
      current.inbox !== "personal" ||
      current.page !== 1 ||
      current.query ||
      current.unreadOnly ||
      personal.items.some((item) => item.unreadCount > 0)
    );
    autoInbox.current = "probing";
    const generation = scope.current,
      controller = new AbortController(),
      unread = { ...baseFilters, unreadOnly: true };
    controllers.current.add(controller);
    void scopedRequest(listPath("business", 1, unread), { signal: controller.signal })
      .then((answer) => {
        const value = readChatThreadPage(answer);
        if (
          !alive.current ||
          controller.signal.aborted ||
          scope.current !== generation ||
          autoInbox.current !== "probing" ||
          value.items.some((thread) => thread.inbox !== "business")
        )
          return;
        autoInbox.current = "done";
        listCache.current.set(listKey("business", 1, unread), value);
        const now = view.current;
        if (value.items.some((thread) => thread.unreadCount > 0) && now.inbox !== "business")
          setBusinessWaiting(true);
        if (
          !mayMove ||
          startingInbox({ personal: [], business: value.items }) !== "business" ||
          now.inbox !== "personal" ||
          now.page !== 1 ||
          now.query ||
          now.unreadOnly ||
          selection.current ||
          writing.current ||
          pendingRef.current
        )
          return;
        setInbox("business");
        setPage(1);
        view.current = { ...now, inbox: "business", page: 1 };
        const cached = listCache.current.get(listKey("business", 1, baseFilters));
        setThreads(cached?.items ?? []);
        setHasMore(cached?.hasMore ?? false);
        setListReady(Boolean(cached));
      })
      // Without an answer the screen simply stays on "Lično".
      .catch(() => {
        if (autoInbox.current === "probing") autoInbox.current = "done";
      })
      .finally(() => controllers.current.delete(controller));
  }, [
    active,
    authorityVerified,
    recoveryReady,
    listReady,
    initialTarget,
    initialBusinessThread,
    scopedRequest,
  ]);
  const handledInquiry = useRef("");
  useEffect(() => {
    if (!active || !initialBusinessThread) {
      handledInquiry.current = "";
      return;
    }
    if (
      !authorityVerified ||
      (store && !recoveryReady) ||
      busy ||
      pending ||
      handledInquiry.current === initialBusinessThread
    )
      return;
    if (inbox !== "business") {
      selection.current = null;
      setSelected(null);
      setConversation(null);
      setDraft("");
      setThreads([]);
      setListReady(false);
      setInbox("business");
      setPage(1);
      return;
    }
    handledInquiry.current = initialBusinessThread;
    selection.current = initialBusinessThread;
    setSelected(initialBusinessThread);
    setConversation(null);
    setDraft("");
    setError("");
    void loadConversation(initialBusinessThread, undefined, true, "business");
  }, [
    active,
    initialBusinessThread,
    authorityVerified,
    store,
    recoveryReady,
    busy,
    pending,
    inbox,
    loadConversation,
  ]);
  const targetKey = initialTarget ? `${initialTarget.kind}:${initialTarget.targetId}` : "";
  useEffect(() => {
    if (!targetKey) {
      handledTarget.current = "";
      return;
    }
    if (
      !active ||
      !initialTarget ||
      !usable ||
      (store && !recoveryReady) ||
      pending ||
      busy ||
      handledTarget.current === targetKey
    )
      return;
    handledTarget.current = targetKey;
    if (
      selection.current === conversation?.thread.id &&
      conversation?.thread.kind === initialTarget.kind &&
      conversation.thread.targetId === initialTarget.targetId
    )
      return;
    void commit({
      action: "open",
      path: "threads",
      body: { ...initialTarget },
      target: { ...initialTarget },
      key: crypto.randomUUID(),
      threadId: null,
    });
  }, [
    active,
    busy,
    commit,
    conversation,
    initialTarget,
    pending,
    targetKey,
    usable,
    store,
    recoveryReady,
  ]);
  useEffect(() => {
    if (!active || !usable) return;
    const refresh = () => {
      if (document.visibilityState !== "visible" || writing.current || pendingRef.current) return;
      void loadList(view.current.inbox, view.current.page, true);
      if (selection.current) void loadConversation(selection.current);
    };
    // Pulling the screen down reads the same two things at once and holds the light until they arrive.
    let pullTimer = 0;
    const onPull = (event: Event) => {
      if (writing.current || pendingRef.current) return;
      window.clearTimeout(pullTimer);
      setPullBefore(new Set(listedIds.current));
      const work: Promise<unknown>[] = [loadList(view.current.inbox, view.current.page, true)];
      if (selection.current) work.push(loadConversation(selection.current));
      const settled = Promise.allSettled(work);
      (event as CustomEvent<PullRefreshDetail>).detail?.waitUntil(settled);
      void settled.then(() => {
        pullTimer = window.setTimeout(() => setPullBefore(null), pullSettleMs + riseMs);
      });
    };
    const timer = window.setInterval(refresh, 10000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener(pullRefreshEvent, onPull);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(pullTimer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener(pullRefreshEvent, onPull);
    };
  }, [active, loadConversation, loadList, usable]);
  // The dots are asked for every few seconds while a conversation is open and in view. When they
  // go away a message has usually just come, so the conversation is read at once.
  useEffect(() => {
    setPeerTyping(false);
    typingSent.current = 0;
    if (!active || !usable || !selected || preview) return;
    let alive = true,
      was = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const now = (await scopedRequest(`threads/${selected}/typing`)).peerTyping === true;
        if (!alive) return;
        setPeerTyping(now);
        if (was && !now) void loadConversation(selected);
        was = now;
      } catch {
        // A courtesy only: a failed check shows no dots.
      }
    };
    void check();
    const timer = window.setInterval(check, 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [active, usable, selected, preview, scopedRequest, loadConversation]);
  // Dots that appear while the reader is at the bottom stay in view.
  useEffect(() => {
    const box = scroll.current;
    if (peerTyping && box && box.scrollHeight - box.scrollTop - box.clientHeight < 120)
      box.scrollTo({ top: box.scrollHeight, behavior: "instant" });
  }, [peerTyping]);
  // The chosen photo's strip takes room from the conversation; its end stays in view too.
  const stripShown = attachment !== null && attachment.thread === selected;
  useEffect(() => {
    const box = scroll.current;
    if (stripShown && box && box.scrollHeight - box.scrollTop - box.clientHeight < 240)
      box.scrollTo({ top: box.scrollHeight, behavior: "instant" });
  }, [stripShown]);
  // While this screen is open it announces new messages in its list itself.
  useEffect(() => (active ? watchInbox() : undefined), [active]);
  // A conversation other than the open one that brings something unread drops in from the top
  // (AnimObavijest). The first read of a list, another page or filter only sets the baseline.
  useEffect(() => {
    listedIds.current = threads.map((thread) => thread.id);
    // The bell's watcher stays quiet only for what this list (and the open conversation) shows.
    if (active)
      showInboxThreads(
        selection.current ? [...listedIds.current, selection.current] : listedIds.current,
      );
    if (!active || !listReady) {
      unreadSeen.current = null;
      return;
    }
    const { snapshot, arrived } = unreadArrival(
      unreadSeen.current,
      listKey(inbox, page, filters),
      threads,
      selection.current,
    );
    unreadSeen.current = snapshot;
    if (arrived)
      banner({
        title: arrived.title,
        // A photo without text is named, never shown here.
        text:
          arrived.lastMessage?.body ||
          (arrived.lastMessage?.image ? t("Fotografija") : t("Nova poruka")),
        // A customer's question to my business has no public link; the list shows it.
        href:
          arrived.inbox === "personal"
            ? messageLink({ kind: arrived.kind, targetId: arrived.targetId })
            : undefined,
      });
  }, [active, listReady, threads, inbox, page, filters, banner, t]);
  const shownKey = listKey(inbox, page, filters);
  const hasThreads = threads.length > 0;
  useEffect(() => {
    if (!hasThreads) {
      setSettledKey(null);
      return;
    }
    if (!listReady || settledKey === shownKey) return;
    let alive = true;
    const rising = threadList.current?.getAnimations?.({ subtree: true }) ?? [];
    void Promise.allSettled(rising.map((animation) => animation.finished)).then(() => {
      if (alive) setSettledKey(shownKey);
    });
    return () => {
      alive = false;
    };
  }, [hasThreads, listReady, settledKey, shownKey]);
  useEffect(() => {
    const last = conversation?.items.at(-1)?.id ?? null;
    if (last && last !== previousLast.current)
      scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: "instant" });
    previousLast.current = last;
  }, [conversation]);
  useEffect(() => {
    if (focusAfterSelection.current === "chat" && selected) {
      chatHeader.current?.focus({ preventScroll: true });
    } else if (focusAfterSelection.current === "list" && !selected) {
      const row = restoreRowFocus.current;
      (row?.isConnected ? row : inboxSearch.current)?.focus({ preventScroll: true });
    }
    focusAfterSelection.current = null;
  }, [selected]);

  /** Sends a request to write; with a conversation its state is read again, without one it is kept here. */
  async function ask(personId: string, threadId: string | null) {
    if (asking || busy || pending || !usable) return;
    const generation = scope.current;
    setAsking(true);
    setError("");
    try {
      const status = readMessageRequestStatus(
        await scopedRequest("requests", messagingWrite({ personId })),
      );
      if (!alive.current || scope.current !== generation) return;
      if (threadId) await loadConversation(threadId, undefined, false);
      else if (status === "requested")
        setGate((shown) => ({
          ...(shown?.personId === personId ? shown : {}),
          personId,
          state: "requested",
        }));
      else {
        // She changed her choice meanwhile: open the conversation after all.
        setGate(null);
        void commit({
          action: "open",
          path: "threads",
          body: { kind: "person", targetId: personId },
          target: { kind: "person", targetId: personId },
          key: crypto.randomUUID(),
          threadId: null,
        });
      }
    } catch (failure) {
      if (!alive.current || scope.current !== generation) return;
      if (messageContactRefusal(failure) !== "closed") fail(failure);
      else if (threadId) void loadConversation(threadId, undefined, false);
      else
        setGate((shown) => ({
          ...(shown?.personId === personId ? shown : {}),
          personId,
          state: "closed",
        }));
    } finally {
      if (alive.current && scope.current === generation) setAsking(false);
    }
  }
  function choose(thread: ChatThread, trigger: HTMLButtonElement) {
    if (busy || pending || selection.current === thread.id) return;
    setGate(null);
    focusAfterSelection.current = "chat";
    restoreRowFocus.current = trigger;
    selection.current = thread.id;
    setSelected(thread.id);
    setDraft(draftCache.current.get(`${thread.inbox}:${thread.id}`) ?? "");
    try {
      store?.saveSelection(thread.id, thread.inbox);
    } catch {
      setStorageWarning(t("Nacrt se trenutno čuva samo dok je aplikacija otvorena."));
    }
    setError("");
    setConversation(conversationCache.current.get(thread.id) ?? null);
    void loadConversation(thread.id);
  }
  function closeConversation() {
    if (busy || pending) return;
    focusAfterSelection.current = "list";
    try {
      store?.clearSelection(selection.current);
    } catch {
      // The draft remains available in storage even if the last-open pointer cannot be cleared.
    }
    selection.current = null;
    setSelected(null);
    setConversation(null);
    setDraft("");
    setError("");
  }
  function switchInbox(next: MessageInbox) {
    autoInbox.current = "done";
    if (next === inbox || busy || pending) return;
    selection.current = null;
    setSelected(null);
    setConversation(null);
    setDraft("");
    setError("");
    setInbox(next);
    setPage(1);
    view.current = { ...view.current, inbox: next, page: 1 };
    const cached = listCache.current.get(listKey(next, 1, filters));
    setThreads(cached?.items ?? []);
    setHasMore(cached?.hasMore ?? false);
    setListReady(Boolean(cached));
  }
  /** Tells the other side this one is writing: at most every three seconds, and once when cleared. */
  function signalTyping(value: string) {
    if (!selected || !usable || preview) return;
    const now = Date.now();
    const writing = value.trim() !== "";
    if (writing ? now - typingSent.current < 3000 : !typingSent.current) return;
    typingSent.current = writing ? now : 0;
    void scopedRequest(`threads/${selected}/typing`, messagingWrite({ typing: writing })).catch(
      () => undefined,
    );
  }
  /** The draft of the open conversation, kept in memory and in this device's storage. */
  function changeDraft(value: string) {
    signalTyping(value);
    if (selected) {
      const selectedInbox = conversation?.thread.inbox ?? inbox;
      draftCache.current.set(`${selectedInbox}:${selected}`, value);
      try {
        const revision = store?.saveDraft(selected, selectedInbox, value);
        draftRevisions.current.set(`${selectedInbox}:${selected}`, revision ?? null);
        store?.saveSelection(selected, selectedInbox);
        unpersistedDrafts.current.delete(`${selectedInbox}:${selected}`);
        setStorageWarning("");
      } catch {
        unpersistedDrafts.current.add(`${selectedInbox}:${selected}`);
        setStorageWarning(t("Nacrt se trenutno čuva samo dok je aplikacija otvorena."));
      }
    }
    setDraft(value);
  }
  function filterUnread(unreadOnly: boolean) {
    autoInbox.current = "done";
    if (busy || pending || filters.unreadOnly === unreadOnly) return;
    setPage(1);
    setFilters((current) => ({ ...current, unreadOnly }));
  }
  function dismissSafetyTip() {
    setShowSafetyTip(false);
    try {
      sessionStorage.setItem("ahibizz.messages.safety-dismissed", "1");
    } catch {
      // Dismissal still applies to the current view.
    }
  }
  function refresh() {
    if (busy || pending) return;
    setError("");
    void loadList(inbox, page, true);
    if (selection.current) void loadConversation(selection.current);
  }
  /** Takes the chosen file as the photo of the next message; nothing is uploaded yet. */
  async function choosePicture(file: File | undefined) {
    if (!file || !conversation?.thread.canSend) return;
    const threadId = conversation.thread.id;
    setError("");
    if (!messagePictureAllowed(file)) {
      setError(t("Fotografija mora biti JPEG, PNG ili WebP do 4 MB."));
      return;
    }
    let blob: Blob;
    try {
      blob = await fitMessagePicture(file);
    } catch {
      setError(t("Fotografija je prevelika. Najviše 4 MB."));
      return;
    }
    if (!alive.current || selection.current !== threadId) return;
    putAttachment({
      thread: threadId,
      blob,
      url: URL.createObjectURL(blob),
      status: "ready",
      imageId: null,
      problem: null,
    });
    composerField.current?.focus();
  }
  /** Uploads the chosen photo, unless the server already has it, and sends the message with it. */
  async function sendPicture(chosen: Attachment, text: string) {
    const generation = scope.current,
      threadId = chosen.thread;
    let imageId = chosen.imageId;
    setError("");
    putAttachment({ ...chosen, status: "sending", problem: null });
    if (!imageId) {
      const controller = new AbortController();
      controllers.current.add(controller);
      setBusy(true);
      try {
        imageId = (
          await uploadMessageImage(threadId, chosen.blob, {
            accountId: expectedAccountId,
            signal: controller.signal,
          })
        ).id;
      } catch (failure) {
        if (!alive.current || scope.current !== generation) return;
        setBusy(false);
        if (attachmentRef.current?.url === chosen.url)
          putAttachment({ ...chosen, status: "failed", problem: t(messagingError(failure)) });
        // A session that ended, or a conversation that is gone, is told as for any request.
        if (failure instanceof MessagingRequestError && [401, 403, 404].includes(failure.status))
          fail(failure);
        return;
      } finally {
        controllers.current.delete(controller);
      }
      if (!alive.current || scope.current !== generation) return;
      setBusy(false);
      if (attachmentRef.current?.url !== chosen.url) return;
      putAttachment({ ...chosen, status: "sending", imageId, problem: null });
    }
    // Its own key: the photo, unlike a draft's text, is not shared with another window.
    await commit({
      action: "send",
      path: `threads/${threadId}/messages`,
      body: { body: text, imageId },
      threadId,
      key: crypto.randomUUID(),
    });
    const left = attachmentRef.current;
    if (alive.current && left?.imageId === imageId && left.status === "sending")
      putAttachment({ ...left, status: "ready" });
  }
  function send() {
    if (!conversation?.thread.canSend || busy || pending) return;
    const chosen = attachmentRef.current;
    if (chosen && chosen.thread === conversation.thread.id) {
      try {
        void sendPicture(chosen, normalizeMessageText(draft, true));
      } catch {
        setError(t("Napiši poruku do 2.000 znakova."));
      }
      return;
    }
    try {
      let commandKey = crypto.randomUUID(),
        draftRevision: string | undefined;
      if (store) {
        const id = conversation.thread.id,
          selectedInbox = conversation.thread.inbox;
        const key = `${selectedInbox}:${id}`;
        if (unpersistedDrafts.current.has(key)) {
          draftRevisions.current.set(key, store.saveDraft(id, selectedInbox, draft));
          unpersistedDrafts.current.delete(key);
          setStorageWarning("");
        } else {
          // A different window may have sent this draft before its storage event arrived.
          const current = store.readDraftState(id, selectedInbox);
          if (current.text !== draft || current.key !== draftRevisions.current.get(key)) {
            draftCache.current.set(key, current.text);
            draftRevisions.current.set(key, current.key);
            setDraft(current.text);
            return;
          }
        }
        const revision = draftRevisions.current.get(key);
        if (!revision) throw new MessagingStorageError();
        // Two windows sending the same immutable draft version share one server command.
        commandKey = revision;
        draftRevision = revision;
      }
      const body = normalizeMessageBody(draft);
      void commit({
        action: "send",
        path: `threads/${conversation.thread.id}/messages`,
        body: { body },
        threadId: conversation.thread.id,
        key: commandKey,
        ...(draftRevision ? { draftRevision } : {}),
      });
    } catch (failure) {
      if (failure instanceof MessagingStorageError) fail(failure);
      else setError(t("Napiši poruku do 2.000 znakova."));
    }
  }
  const thread = conversation?.thread;
  // The first message that was new when this conversation was opened; it keeps its line while
  // the conversation stays open, though opening it marks everything read.
  if (thread && newFrom.current?.id !== thread.id)
    newFrom.current = { id: thread.id, after: thread.readSequence };
  const firstNew =
    conversation?.items.findIndex(
      (item) => item.from !== "me" && item.sequence > (newFrom.current?.after ?? Infinity),
    ) ?? -1;
  const newCount =
    firstNew >= 0
      ? (conversation?.items.slice(firstNew).filter((item) => item.from !== "me").length ?? 0)
      : 0;
  const shownThread = thread ?? threads.find((item) => item.id === selected);
  const interactionLocked = busy || Boolean(pending);
  // "Pročitano" and "Poslano" under my own messages; nothing where the server tells no reading.
  const receipts = messageReceipts(conversation?.items ?? [], thread?.peerReadSequence);
  const photoAlt = (item: ChatMessage) =>
    item.from === "me"
      ? t("Tvoja fotografija")
      : t("Fotografija od {name}", { name: thread ? peerName(thread) : "" });
  const viewedItem =
    openPhoto && thread && openPhoto.thread === thread.id
      ? conversation?.items.find((item) => item.image?.id === openPhoto.image)
      : undefined;
  const viewedPhoto: MessagePhoto | null =
    thread && viewedItem?.image
      ? {
          src: messageImagePath(thread.id, viewedItem.image.id, "full"),
          alt: photoAlt(viewedItem),
          width: viewedItem.image.width,
          height: viewedItem.image.height,
        }
      : null;
  // Photos are sent over the live connection only; the fixture of a preview has no upload.
  const pictures = usable && !preview && request === messagingRequest;
  const chosenPicture = attachment && attachment.thread === thread?.id ? attachment : null;
  const today = new Date();
  if (conversation) {
    const last = conversation.items.at(-1)?.sequence ?? 0;
    const seen = bubbles.current;
    if (seen?.thread !== conversation.thread.id)
      bubbles.current = { thread: conversation.thread.id, last, fresh: new Set() };
    else if (last > seen.last) {
      for (const item of conversation.items) if (item.sequence > seen.last) seen.fresh.add(item.id);
      seen.last = last;
    }
  }
  const freshBubbles = bubbles.current?.fresh;
  const datedMessages = conversation?.items.map((item) => {
    const date = new Date(item.createdAt);
    return { item, date, day: dayHeading(date, today, locale) };
  });
  // Conversations with something unread among those listed; the list itself has more pages.
  const unreadShown = threads.filter((item) => item.unreadCount > 0).length;
  const feedback = (
    <>
      {error && (
        <div role="alert" className={styles.error}>
          <p>{error}</p>
          {listFailed && !requiresLogin && (
            <button
              type="button"
              className={styles.retry}
              disabled={loading}
              onClick={() => {
                setError("");
                void loadList(inbox, page);
              }}
            >
              {t("Pokušaj ponovo")}
            </button>
          )}
          {requiresLogin && !preview && (
            <Link
              href="/prijava?nastavi=%2Fnalog%3Fodjeljak%3Dporuke"
              target={pending ? "_blank" : undefined}
              rel={pending ? "noopener" : undefined}
              aria-label={pending ? t("Prijavi se u novoj kartici") : undefined}
            >
              {t("Prijavi se")}
            </Link>
          )}
        </div>
      )}
      {storageWarning && (
        <p role="status" className={styles.error}>
          {storageWarning}
        </p>
      )}
      {pending && (
        <div role="status" className={styles.pending}>
          <span>
            {pending.receipt
              ? t("Promjena je primljena. Provjeri razgovor.")
              : t("Zahtjev nije potvrđen. Provjeri prije nove poruke.")}
          </span>
          <button type="button" disabled={busy} onClick={() => void commit(pending)}>
            {busy ? t("Provjeravam…") : t("Provjeri")}
          </button>
        </div>
      )}
    </>
  );
  return (
    <section
      className={styles.workspace}
      aria-label={t("Poruke")}
      data-design="messages-panel"
      data-message-chat={active && (selected || gate) ? "open" : undefined}
    >
      <div className={`${styles.layout} ${selected || gate ? styles.hasSelection : ""}`}>
        <aside className={styles.sidebar} aria-label={t("Razgovori")}>
          <header className={styles.inboxHeader}>
            <div className={styles.inboxTitle}>
              {heading ? (
                <h1>{t("Poruke")}</h1>
              ) : (
                <strong className={styles.sectionLabel}>{t("Razgovori")}</strong>
              )}
              <div>
                {unreadShown > 0 && (
                  <span className={styles.unreadTotal}>
                    {t(
                      bosnianForm(
                        unreadShown,
                        msg("{count} nepročitan"),
                        msg("{count} nepročitana"),
                        msg("{count} nepročitanih"),
                      ),
                      { count: unreadShown },
                    )}
                  </span>
                )}
                <button
                  type="button"
                  className={styles.refresh}
                  onClick={refresh}
                  disabled={interactionLocked || !usable}
                  aria-label={t("Osvježi razgovore")}
                  title={t("Osvježi razgovore")}
                >
                  <Icon name="refresh" />
                </button>
                <button
                  type="button"
                  className={`ui-round ${styles.searchToggle}`}
                  data-look="soft"
                  aria-label={t("Pretraži razgovore")}
                  aria-expanded={searchOpen || Boolean(search)}
                  aria-controls={`${heading ? "inbox" : "business-inbox"}-search`}
                  disabled={interactionLocked || !usable}
                  onClick={() => {
                    const next = !(searchOpen || Boolean(search));
                    setSearchOpen(next);
                    if (next) requestAnimationFrame(() => inboxSearch.current?.focus());
                  }}
                >
                  <Icon name="search" />
                </button>
                {heading && <HeaderBell className={styles.inboxBell} />}
              </div>
            </div>
            <div
              className={styles.searchField}
              id={`${heading ? "inbox" : "business-inbox"}-search`}
              data-open={searchOpen || Boolean(search) || undefined}
            >
              <span className={styles.searchIcon}>
                <Icon name="search" />
              </span>
              <input
                ref={inboxSearch}
                type="search"
                autoComplete="off"
                aria-label={t("Pretraži razgovore")}
                placeholder={t("Pretraži razgovore")}
                maxLength={messageSearchLimit}
                disabled={interactionLocked || !usable}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className={styles.clearSearch}
                  disabled={interactionLocked}
                  aria-label={t("Obriši pretragu")}
                  onClick={() => {
                    setSearch("");
                    inboxSearch.current?.focus();
                  }}
                >
                  <Icon name="close" />
                </button>
              )}
            </div>
            <fieldset className={styles.pills}>
              <legend className={styles.srOnly}>{t("Sandučić")}</legend>
              <button
                type="button"
                className="ui-pill"
                aria-pressed={inbox === "personal"}
                onClick={() => switchInbox("personal")}
                disabled={interactionLocked}
              >
                {t("Lično")}
              </button>
              <button
                type="button"
                className="ui-pill"
                aria-pressed={inbox === "business"}
                onClick={() => {
                  setBusinessWaiting(false);
                  switchInbox("business");
                }}
                disabled={interactionLocked}
              >
                {t("Moje djelatnosti")}
                {businessWaiting && inbox !== "business" && (
                  <>
                    <span className={styles.waitingDot} aria-hidden="true" />
                    <span className={styles.srOnly}>{t("nepročitanih poruka")}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                className="ui-pill"
                data-toggle=""
                aria-pressed={filters.unreadOnly}
                onClick={() => filterUnread(!filters.unreadOnly)}
                disabled={interactionLocked}
              >
                {t("Nepročitani")}
              </button>
            </fieldset>
          </header>
          {!selected && !gate && feedback}
          {showSafetyTip && !filters.query && !filters.unreadOnly && (
            <div className={styles.infoBanner}>
              <Icon name="shield" />
              <Link href="/pomoc?tema=sigurnost">{t("Savjeti za sigurno dopisivanje")}</Link>
              <button
                className={styles.clearSearch}
                type="button"
                aria-label={t("Sakrij savjet")}
                onClick={dismissSafetyTip}
              >
                <Icon name="close" />
              </button>
            </div>
          )}
          <div className={styles.threadList} aria-busy={loading}>
            <SkeletonSwap
              loading={threads.length === 0 && !listReady && (loading || !error)}
              skeleton={<LoadingSkeleton label={t("Otvaram poruke…")} rows={3} />}
            >
              <EmptySwap
                empty={threads.length === 0 && !listFailed}
                emptyView={
                  <div className={styles.listEmpty} role="status">
                    <Icon name={filters.query ? "search" : "message"} />
                    <strong>
                      {filters.query
                        ? t("Nema rezultata")
                        : filters.unreadOnly
                          ? t("Nema nepročitanih razgovora")
                          : t("Još nemaš poruka")}
                    </strong>
                    {/* As drawn (board Nema poruka): the way to a first conversation. */}
                    {!filters.query && !filters.unreadOnly && (
                      <>
                        <span>{t("Piši djelatnosti s njene stranice. Odgovori stižu ovdje.")}</span>
                        <Link className="button button-primary" href="/pretraga" prefetch={false}>
                          {t("Pronađi djelatnost")}
                        </Link>
                      </>
                    )}
                  </div>
                }
              >
                <div
                  ref={threadList}
                  className={styles.threads}
                  data-stagger=""
                  data-settled={settledKey === shownKey && hasThreads ? "" : undefined}
                >
                  {threads.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-new={pulledIn(pullBefore, item.id) ? "" : undefined}
                      style={
                        pulledIn(pullBefore, item.id)
                          ? { animationDelay: `${pullSettleMs}ms` }
                          : undefined
                      }
                      className={`${styles.thread} ${selected === item.id ? styles.selected : ""} ${item.unreadCount ? styles.unreadThread : ""}`}
                      aria-current={selected === item.id ? "true" : undefined}
                      onClick={(event) => choose(item, event.currentTarget)}
                      disabled={interactionLocked}
                    >
                      <ThreadAvatar thread={item} />
                      <span className={styles.threadBody}>
                        <strong dir="auto">{item.title}</strong>
                        {item.kind === "business" && (
                          <span className={styles.threadContext}>{t(threadContext(item))}</span>
                        )}
                        <span className={styles.threadPreview}>
                          {item.lastMessage
                            ? item.lastMessage.body ||
                              (item.lastMessage.image ? t("Fotografija") : "")
                            : t("Započni razgovor")}
                        </span>
                      </span>
                      <span className={styles.threadMeta}>
                        {item.lastMessage && (
                          <time
                            dateTime={item.lastMessage.createdAt}
                            title={messageDayLabel(new Date(item.lastMessage.createdAt), locale)}
                          >
                            {previewDate(new Date(item.lastMessage.createdAt), today, locale)}
                          </time>
                        )}
                        {item.unreadCount > 0 && (
                          <span className={styles.unread}>
                            {item.unreadCount > 99 ? "99+" : item.unreadCount}
                            <span className={styles.srOnly}> {t("nepročitanih poruka")}</span>
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </EmptySwap>
            </SkeletonSwap>
          </div>
          {(page > 1 || hasMore) && (
            <nav className={styles.pagination} aria-label={t("Stranice razgovora")}>
              <button
                type="button"
                disabled={page === 1 || busy || Boolean(pending)}
                onClick={() => setPage(page - 1)}
              >
                {t("Prethodna")}
              </button>
              <span>{page}</span>
              <button
                type="button"
                disabled={!hasMore || busy || Boolean(pending)}
                onClick={() => setPage(page + 1)}
              >
                {t("Sljedeća")}
              </button>
            </nav>
          )}
        </aside>
        <section
          className={styles.conversation}
          aria-label={shownThread ? `Razgovor: ${shownThread.title}` : t("Izabrani razgovor")}
        >
          {selected ? (
            <>
              <header className={styles.conversationHeader} ref={chatHeader} tabIndex={-1}>
                <button
                  type="button"
                  className={styles.back}
                  aria-label={t("Nazad na razgovore")}
                  disabled={interactionLocked}
                  onClick={closeConversation}
                >
                  <Icon name="arrow" />
                </button>
                <div className={styles.conversationIdentity}>
                  <ThreadAvatar thread={shownThread} />
                  <div className={styles.conversationTitle}>
                    <h2>{shownThread?.title ?? t("Razgovor")}</h2>
                    {shownThread && <span>{t(threadContext(shownThread))}</span>}
                  </div>
                </div>
                {thread && (
                  <details
                    className={styles.conversationMenu}
                    onKeyDown={(event) => {
                      if (event.key !== "Escape" || !event.currentTarget.open) return;
                      event.currentTarget.open = false;
                      event.currentTarget.querySelector("summary")?.focus();
                    }}
                  >
                    <summary aria-label={t("Opcije razgovora")} title={t("Opcije razgovora")}>
                      <Icon name="more" />
                    </summary>
                    <div className={styles.menuItems}>
                      <button
                        type="button"
                        className={styles.block}
                        disabled={interactionLocked}
                        onClick={(event) => {
                          const menu = event.currentTarget.closest("details");
                          if (menu) menu.open = false;
                          void commit({
                            action: "block",
                            path: `threads/${thread.id}/block`,
                            body: { blocked: !thread.blockedByMe },
                            threadId: thread.id,
                            key: crypto.randomUUID(),
                          });
                        }}
                      >
                        {thread.kind === "person"
                          ? t(thread.blockedByMe ? "Odblokiraj korisnika" : "Blokiraj korisnika")
                          : t(thread.blockedByMe ? "Odblokiraj razgovor" : "Blokiraj razgovor")}
                      </button>
                      {!preview && (
                        <Link href={reportUrl("conversation", thread.id)} className={styles.report}>
                          {t("Prijavi razgovor")}
                        </Link>
                      )}
                    </div>
                  </details>
                )}
              </header>
              {feedback}
              <div
                ref={scroll}
                className={styles.messages}
                role="log"
                aria-label={t("Historija poruka")}
                aria-live="polite"
                aria-busy={reading}
              >
                {conversation?.hasMore && (
                  <button
                    type="button"
                    className={styles.older}
                    disabled={older || busy || Boolean(pending)}
                    onClick={() => void loadConversation(selected, conversation.items[0]?.sequence)}
                  >
                    {older ? t("Otvaram…") : t("Starije poruke")}
                  </button>
                )}
                {reading && !conversation && (
                  <p className={styles.centerNote}>{t("Otvaram razgovor…")}</p>
                )}
                {datedMessages?.map(({ item, date, day }, index) => {
                  const previous = datedMessages[index - 1];
                  const next = datedMessages[index + 1];
                  const isDayStart = previous?.day !== day;
                  const startsGroup = isDayStart || previous?.item.from !== item.from;
                  const endsGroup = next?.day !== day || next?.item.from !== item.from;
                  return (
                    <div key={item.id} className={styles.bubbleStack}>
                      {isDayStart && <div className={styles.day}>{day}</div>}
                      {index === firstNew && newCount > 0 && (
                        <div className={styles.newLine}>
                          <span>{t(newMessagesText(newCount), { count: newCount })}</span>
                        </div>
                      )}
                      <div
                        className={`${styles.messageRow} ${item.from === "me" ? styles.fromMe : ""} ${startsGroup ? styles.groupStart : ""} ${endsGroup ? styles.groupEnd : ""}`}
                      >
                        <div
                          className={styles.bubble}
                          data-fresh={freshBubbles?.has(item.id) || undefined}
                        >
                          {item.image && thread && (
                            <button
                              type="button"
                              className={styles.photo}
                              title={t("Otvori fotografiju")}
                              style={
                                {
                                  "--photo-ratio": item.image.width / item.image.height,
                                } as CSSProperties
                              }
                              onClick={() =>
                                item.image && showPhoto({ thread: thread.id, image: item.image.id })
                              }
                            >
                              {/* biome-ignore lint/performance/noImgElement: private to the conversation, never optimized or cached. */}
                              <img
                                src={messageImagePath(thread.id, item.image.id, "thumb")}
                                alt={photoAlt(item)}
                                width={item.image.width}
                                height={item.image.height}
                                loading="lazy"
                                decoding="async"
                              />
                            </button>
                          )}
                          {item.body && <p dir="auto">{item.body}</p>}
                          <span
                            className={styles.bubbleMeta}
                            data-mark={
                              item.id === receipts.read || item.id === receipts.sent || undefined
                            }
                          >
                            <time dateTime={item.createdAt}>{messageTime.format(date)}</time>
                            {item.id === receipts.read && (
                              <span className={styles.receipt}>{t("Pročitano")}</span>
                            )}
                            {item.id === receipts.sent && (
                              <span className={styles.receipt}>{t("Poslano")}</span>
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {peerTyping && (
                  <div className={`${styles.messageRow} ${styles.groupStart} ${styles.groupEnd}`}>
                    <div className={styles.typing} role="status">
                      <span aria-hidden="true" />
                      <span aria-hidden="true" />
                      <span aria-hidden="true" />
                      <span className={styles.srOnly}>{t("Sagovornik piše…")}</span>
                    </div>
                  </div>
                )}
                {conversation && conversation.items.length === 0 && !thread?.contact && (
                  <div className={styles.emptyConversation}>
                    <Icon name="message" />
                    <strong>{t("Razgovor počinje ovdje")}</strong>
                    <span>{t("Pošalji prvu poruku.")}</span>
                  </div>
                )}
              </div>
              {thread?.contact && (
                <div className={styles.contactBar}>
                  <ContactNotice
                    state={thread.contact}
                    name={thread.title.split(/\s+/u)[0]}
                    busy={asking || interactionLocked}
                    onAsk={() => void ask(thread.targetId, thread.id)}
                  />
                </div>
              )}
              {thread && !thread.canSend && !thread.contact && (
                <p className={styles.composerInfo}>
                  <Icon name="info" />
                  {thread.blocked
                    ? t("Razgovor je blokiran.")
                    : t("Na ovaj razgovor trenutno ne možeš odgovoriti.")}
                </p>
              )}
              {preview && onSimulateReply && thread && (
                <button
                  type="button"
                  className={styles.simulate}
                  disabled={busy || Boolean(pending) || !thread.canSend}
                  onClick={async () => {
                    try {
                      await onSimulateReply(thread.id);
                      await loadConversation(thread.id);
                      await loadList(inbox, page, true);
                    } catch (failure) {
                      fail(failure);
                    }
                  }}
                >
                  {t("Isprobaj odgovor")}
                </button>
              )}
              {thread?.canSend && thread.inbox === "business" && thread.kind === "business" && (
                <fieldset className={styles.quick}>
                  <legend>{t("Brzi odgovori")}</legend>
                  <div>
                    {quickReplies(thread.targetId).map((reply) => (
                      <button
                        key={reply.label}
                        type="button"
                        disabled={busy || Boolean(pending)}
                        onClick={() =>
                          changeDraft(
                            draft.trim()
                              ? `${draft.trimEnd()} ${t(reply.text, reply.vars)}`
                              : t(reply.text, reply.vars),
                          )
                        }
                      >
                        {t(reply.label)}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              {thread?.canSend && (
                <form
                  className={styles.composer}
                  data-design="message-composer"
                  onSubmit={(event) => {
                    event.preventDefault();
                    send();
                  }}
                >
                  {chosenPicture && (
                    <div className={styles.attachment} data-state={chosenPicture.status}>
                      <span className={styles.attachmentThumb}>
                        {/* biome-ignore lint/performance/noImgElement: the chosen file itself, shown from the device's memory. */}
                        <img src={chosenPicture.url} alt={t("Izabrana fotografija")} />
                        <button
                          type="button"
                          className={styles.attachmentRemove}
                          aria-label={t("Ukloni fotografiju")}
                          title={t("Ukloni fotografiju")}
                          disabled={interactionLocked}
                          onClick={() => {
                            putAttachment(null);
                            composerField.current?.focus();
                          }}
                        >
                          <Icon name="close" />
                        </button>
                      </span>
                      <span
                        className={styles.attachmentState}
                        role={chosenPicture.status === "failed" ? "alert" : "status"}
                      >
                        {chosenPicture.status === "sending" && (
                          <>
                            <Spinner />
                            {t("Šaljem fotografiju…")}
                          </>
                        )}
                        {chosenPicture.status === "failed" &&
                          (chosenPicture.problem ?? t("Fotografija nije poslana. Pokušaj ponovo."))}
                      </span>
                      {chosenPicture.status === "failed" && (
                        <button
                          type="button"
                          className={styles.attachmentRetry}
                          disabled={interactionLocked}
                          onClick={send}
                        >
                          {t("Pokušaj ponovo")}
                        </button>
                      )}
                    </div>
                  )}
                  {pictures && (
                    <>
                      <input
                        ref={filePicker}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        hidden
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          // The same file can be chosen again after it was removed.
                          event.target.value = "";
                          void choosePicture(file);
                        }}
                      />
                      <button
                        type="button"
                        className={styles.attach}
                        aria-label={t("Dodaj fotografiju")}
                        title={t("Dodaj fotografiju")}
                        disabled={interactionLocked}
                        onClick={() => filePicker.current?.click()}
                      >
                        <Icon name="image" />
                      </button>
                    </>
                  )}
                  <label className={styles.srOnly} htmlFor={`message-${selected}`}>
                    {t("Tvoja poruka")}
                  </label>
                  <textarea
                    ref={composerField}
                    id={`message-${selected}`}
                    rows={1}
                    maxLength={2000}
                    value={draft}
                    placeholder={t("Napiši poruku…")}
                    disabled={!thread?.canSend || busy || Boolean(pending)}
                    onChange={(event) => changeDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                        event.preventDefault();
                        send();
                      }
                    }}
                  />
                  <button
                    type="submit"
                    className={styles.send}
                    aria-label={t("Pošalji poruku")}
                    disabled={
                      !thread?.canSend ||
                      (!draft.trim() && !chosenPicture) ||
                      busy ||
                      Boolean(pending)
                    }
                  >
                    <Icon name="arrow" />
                    <span>{t("Pošalji")}</span>
                  </button>
                </form>
              )}
            </>
          ) : gate ? (
            <>
              <header className={styles.conversationHeader}>
                <button
                  type="button"
                  className={styles.back}
                  aria-label={t("Nazad na razgovore")}
                  disabled={asking}
                  onClick={() => {
                    setGate(null);
                    setError("");
                  }}
                >
                  <Icon name="arrow" />
                </button>
                <div className={styles.conversationIdentity}>
                  <div className={styles.conversationTitle}>
                    <h2>{gate.name ?? t("Lični razgovor")}</h2>
                  </div>
                </div>
              </header>
              {feedback}
              <div className={styles.contactScreen}>
                {gate.name && (
                  <div className={styles.contactPerson}>
                    <span className={styles.contactAvatar} aria-hidden="true">
                      {initials(gate.name)}
                    </span>
                    <strong>{gate.name}</strong>
                  </div>
                )}
                <ContactNotice
                  state={gate.state}
                  name={gate.name?.split(/s+/u)[0]}
                  busy={asking || interactionLocked}
                  onAsk={() => void ask(gate.personId, null)}
                />
              </div>
            </>
          ) : (
            <div className={styles.welcome}>
              <span className={styles.welcomeIcon}>
                <Icon name="message" />
              </span>
              <h2>{t("Izaberi razgovor")}</h2>
            </div>
          )}
        </section>
      </div>
      <MessagePhotoViewer photo={viewedPhoto} onClose={hidePhoto} />
    </section>
  );
}
