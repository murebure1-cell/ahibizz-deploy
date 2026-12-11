"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { BlockState } from "../../lib/account-blocks";
import { businessUuid } from "../../lib/business-today";
import {
  type PublicPerson,
  type PublicPersonStats,
  publicPersonImageUrl,
  type Relationship,
  readPublicPerson,
  readPublicPersonStats,
  readRelationship,
} from "../../lib/connections";
import {
  ConnectionRequestError,
  connectionAccountRequest,
  connectionError,
  connectionRequest,
} from "../../lib/connections-client";
import { msg } from "../../lib/i18n/translate";
import { messageLink } from "../../lib/messaging";
import { workStatusLabels } from "../../lib/people";
import type { PersonBusinessesRequest } from "../../lib/person-businesses";
import { reportUrl } from "../../lib/support-requests";
import { ShareButton } from "../directory/ShareButton";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { PlatformBadges } from "../people/PlatformBadges";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { VerificationBadge } from "../VerificationBadge";
import { ViewBeacon } from "../ViewBeacon";
import styles from "./connections.module.css";
import { PersonAvatar, type PersonMediaUrl, personLocation } from "./PeopleSearch";
import { useProfileBlock } from "./ProfileBlockAction";
import { PublicPersonBusinesses } from "./PublicPersonBusinesses";
import look from "./person-profile.module.css";

type Action = "request" | "accept" | "decline" | "cancel" | "remove";
type PendingWrite = {
  path: string;
  body: string;
  expectedVersion: number;
  personId: string;
  action: Action;
  actorId: string;
  uncertain: boolean;
};
function relationshipNotice(relationship: Relationship): string {
  if (relationship.status === "accepted") return msg("Sada ste prijatelji.");
  if (relationship.status === "pending")
    return relationship.direction === "incoming"
      ? msg("Imaš zahtjev za prijateljstvo.")
      : msg("Zahtjev je poslan.");
  if (relationship.status === "declined") return msg("Zahtjev je odbijen.");
  if (relationship.status === "cancelled") return msg("Zahtjev je povučen.");
  return msg("Prijateljstvo je uklonjeno.");
}

type ProfileProps = {
  personId: string;
  preview?: boolean;
  request?: typeof connectionRequest;
  ownProfileHref?: string;
  loginHref?: string;
  imageUrl?: PersonMediaUrl;
  messageHref?: string;
  businessRequest?: PersonBusinessesRequest;
};

export function PublicPersonProfile(props: ProfileProps) {
  const boundary = useMemo(
    () => ({ personId: props.personId, request: props.request, preview: props.preview }),
    [props.personId, props.request, props.preview],
  );
  const mounted = useRef({ boundary, key: 0 });
  if (mounted.current.boundary !== boundary)
    mounted.current = { boundary, key: mounted.current.key + 1 };
  return <PersonProfile key={mounted.current.key} {...props} />;
}

function PersonProfile({
  personId,
  preview = false,
  request = connectionRequest,
  ownProfileHref = "/nalog?odjeljak=profil",
  loginHref,
  imageUrl = publicPersonImageUrl,
  messageHref,
  businessRequest,
}: ProfileProps) {
  const { t, locale } = useI18n();
  const [contact, setContact] = useState<BlockState | null>(null);
  const [stats, setStats] = useState<PublicPersonStats | null>(null);
  const [story, setStory] = useState<string | null>(null);
  // No such public profile: trying again cannot help, so the way out is the people search.
  const [missing, setMissing] = useState(false);
  const tabId = useId();
  const [person, setPerson] = useState<PublicPerson | null>(null),
    [relationship, setRelationship] = useState<Relationship | null>(null),
    [viewerId, setViewerId] = useState<string | null>(null),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState<PendingWrite | null>(null);
  // The options sheet: its rows, or the question before blocking, unblocking or removing.
  const [sheet, setSheet] = useState<"rows" | "block" | "unblock" | "remove" | null>(null);
  const [titled, setTitled] = useState(false);
  const nameRef = useRef<HTMLHeadingElement>(null);
  const toast = useToast();
  const api = useRef(request),
    revision = useRef(0),
    controller = useRef<AbortController | null>(null),
    writing = useRef(false),
    live = useRef(false),
    currentId = useRef(personId);
  const capturedActor = useRef<string | null | undefined>(undefined);
  api.current = request;
  currentId.current = personId;

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      revision.current++;
      controller.current?.abort();
    };
  }, []);

  const load = useCallback(async () => {
    controller.current?.abort();
    const nextController = new AbortController(),
      current = ++revision.current;
    controller.current = nextController;
    if (preview && api.current === connectionRequest) {
      setError(t("Pregled profila trenutno nije dostupan."));
      return;
    }
    setLoading(true);
    setError("");
    setMissing(false);
    try {
      const path = `people/${encodeURIComponent(personId)}`;
      const options = { signal: nextController.signal };
      const result = capturedActor.current
        ? await connectionAccountRequest(api.current, capturedActor.current, path, options)
        : await api.current(path, options);
      const next = readPublicPerson(result.person);
      const relation = readRelationship(result.relationship);
      if (
        next.id !== personId ||
        relation.personId !== personId ||
        !(result.viewerId === null || typeof result.viewerId === "string")
      )
        throw new Error("invalid_public_person");
      if (!live.current || nextController.signal.aborted || current !== revision.current) return;
      if (capturedActor.current && result.viewerId !== capturedActor.current)
        throw new ConnectionRequestError(401, "ACCOUNT_IDENTITY_CHANGED");
      capturedActor.current = result.viewerId;
      setPerson(next);
      setStats(readPublicPersonStats(result.stats));
      setStory(
        typeof result.storyBusinessId === "string" && businessUuid(result.storyBusinessId)
          ? result.storyBusinessId
          : null,
      );
      setRelationship(relation);
      setViewerId(result.viewerId);
      return relation;
    } catch (failure) {
      if (live.current && !nextController.signal.aborted && current === revision.current) {
        if (failure instanceof ConnectionRequestError && [401, 403, 404].includes(failure.status)) {
          setPerson(null);
          setRelationship(null);
          setViewerId(null);
          setNotice("");
          setPending((intent) => (intent?.uncertain ? intent : null));
        }
        const gone = failure instanceof ConnectionRequestError && failure.status === 404;
        setMissing(gone);
        setError(gone ? t("Ovaj profil nije javno dostupan.") : t(connectionError(failure)));
      }
    } finally {
      if (live.current && current === revision.current) setLoading(false);
    }
  }, [personId, preview, t]);

  useEffect(() => {
    setStats(null);
    setStory(null);
    setPerson(null);
    setRelationship(null);
    setViewerId(null);
    setPending(null);
    setNotice("");
    void load();
    return () => {
      revision.current++;
      controller.current?.abort();
    };
  }, [load]);

  // The name in the top row appears once the card's own name has scrolled away (prototype
  // trakaNaSkrol).
  const shownId = person?.id;
  useEffect(() => {
    const element = nameRef.current;
    if (!shownId || !element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) =>
      setTitled(entry ? !entry.isIntersecting : false),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [shownId]);

  async function send(intent: PendingWrite) {
    if (writing.current || (preview && api.current === connectionRequest)) return;
    writing.current = true;
    revision.current++;
    controller.current?.abort();
    setBusy(true);
    setError("");
    setNotice("");
    setPending(intent);
    try {
      const result = await connectionAccountRequest(api.current, intent.actorId, intent.path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: intent.body,
      });
      const next = readRelationship(result.relationship);
      if (next.personId !== intent.personId || next.version <= intent.expectedVersion)
        throw new Error("unconfirmed_relationship");
      if (live.current && currentId.current === intent.personId) {
        setRelationship(null);
        setPending(null);
        const current = await load();
        if (current && live.current && currentId.current === intent.personId)
          setNotice(t(relationshipNotice(current)));
      }
    } catch (failure) {
      if (live.current && currentId.current === intent.personId) {
        setError(t(connectionError(failure)));
        const denied =
          failure instanceof ConnectionRequestError && [401, 403].includes(failure.status);
        if (denied) {
          setRelationship(null);
          setViewerId(null);
          setNotice("");
        }
        if (
          failure instanceof ConnectionRequestError &&
          failure.status >= 400 &&
          failure.status < 500 &&
          failure.status !== 408 &&
          !(denied && intent.uncertain)
        ) {
          setPending(null);
          if (failure.status === 409) void load();
        } else intent.uncertain = true;
      }
    } finally {
      writing.current = false;
      if (live.current && currentId.current === intent.personId) setBusy(false);
    }
  }

  function act(action: Action) {
    if (!person || person.id !== personId || !relationship || !viewerId || busy || pending) return;
    const path =
      action === "request"
        ? `people/${encodeURIComponent(person.id)}/request`
        : relationship.id
          ? `connections/${encodeURIComponent(relationship.id)}/${action}`
          : null;
    if (!path) return;
    const intent: PendingWrite = {
      path,
      body: JSON.stringify({
        expectedVersion: relationship.version,
        idempotencyKey: crypto.randomUUID(),
      }),
      expectedVersion: relationship.version,
      personId: person.id,
      action,
      actorId: viewerId,
      uncertain: false,
    };
    void send(intent);
  }

  const currentPerson = person?.id === personId;
  const disabled = busy || loading || pending !== null;
  const signIn =
    loginHref ?? `/prijava?nastavi=${encodeURIComponent(`/ljudi/${encodeURIComponent(personId)}`)}`;
  const other = Boolean(person && viewerId !== person.id);
  const block = useProfileBlock({
    accountId:
      !preview && viewerId && viewerId !== personId && request === connectionRequest
        ? viewerId
        : null,
    personId,
    onContact: setContact,
  });
  const canWrite = other && contact?.canContact !== false && (!preview || Boolean(messageHref));
  const options = !preview && other && viewerId !== null;
  // The place under the name, as drawn: the city, or the country when no city is given.
  const location = person ? person.city || personLocation(person, locale) : "";
  const relation = relationship?.status;
  // The name inside a translated title keeps its own direction (a Latin name in Arabic).
  const isolated = person ? `\u2068${person.name}\u2069` : "";
  const blockedNote =
    contact?.canContact === false
      ? contact.blockedByMe
        ? t("Blokiran korisnik")
        : t("Kontakt trenutno nije dostupan")
      : "";

  function closeOptions() {
    setSheet(null);
  }
  async function confirmBlock() {
    const blocking = !block.state?.blockedByMe;
    if (await block.change()) {
      closeOptions();
      toast(blocking ? t("Korisnik je blokiran.") : t("Korisnik je odblokiran."));
    }
  }
  function fromSheet(action: Action) {
    closeOptions();
    act(action);
  }

  const message = canWrite && person && (
    <Link
      className="button"
      href={messageHref ?? messageLink({ kind: "person", targetId: person.id })}
    >
      <Icon name="message" /> {t("Poruka")}
    </Link>
  );

  return (
    <section className={look.root} aria-label={t("Javni lični profil")}>
      {!currentPerson && error && (
        <div className={styles.error} role="alert">
          <p>{error}</p>
          {missing ? (
            <Link href="/ljudi" className={styles.secondary} prefetch={false}>
              {t("Pronađi ljude")}
            </Link>
          ) : (
            <button
              type="button"
              className={styles.secondary}
              disabled={busy || loading}
              onClick={() => (pending ? void send(pending) : void load())}
            >
              {t("Pokušaj ponovo")}
            </button>
          )}
        </div>
      )}
      {!currentPerson && !error && (
        <section className={styles.skeleton} aria-busy="true" aria-label={t("Profil")}>
          <span />
          <span />
          <span />
        </section>
      )}
      {person && currentPerson && (
        // A screen under Ljudi, as drawn: the tab bar steps aside (navigation/tab-bar.module.css).
        <article
          className={look.page}
          data-founder={person.platformFounder ? "" : undefined}
          data-hides-tab-bar=""
        >
          {!preview && viewerId !== person.id && <ViewBeacon kind="person" id={person.id} />}
          {/* The top row as drawn (prototype "pushani"): back, the name once the card has
              scrolled away, share and the person's options. */}
          <header className={look.bar} data-titled={titled || undefined}>
            <Link href="/ljudi" className={look.round} aria-label={t("Nazad")} prefetch={false}>
              <Icon name="chevron" className={look.backIcon} />
            </Link>
            <p className={look.barTitle} aria-hidden="true">
              <bdi>{person.name}</bdi>
            </p>
            <div className={look.barEnd}>
              {!preview && (
                <ShareButton
                  title={person.name}
                  path={`/ljudi/${encodeURIComponent(person.id)}`}
                  className={look.round}
                  statusClassName={look.shareStatus}
                />
              )}
              {options && (
                <button
                  type="button"
                  className={look.round}
                  aria-label={t("Još opcija")}
                  aria-haspopup="dialog"
                  onClick={() => setSheet("rows")}
                >
                  <Icon name="more" />
                </button>
              )}
            </div>
          </header>
          {/* The person's card: photo, name, place and the marks under the name. */}
          <div className={look.card}>
            {story && !preview ? (
              <Link
                href={`/story/${story}?osoba=${encodeURIComponent(person.id)}`}
                className={look.portrait}
                data-story=""
                aria-label={t("Pogledaj reels")}
                prefetch={false}
              >
                <span className={look.storyRing} aria-hidden="true" />
                <PersonAvatar person={person} imageUrl={imageUrl} large toned />
              </Link>
            ) : (
              <span className={look.portrait}>
                {person.platformFounder && <span className={look.ring} aria-hidden="true" />}
                <PersonAvatar person={person} imageUrl={imageUrl} large toned />
              </span>
            )}
            <div className={look.who}>
              <h1 ref={nameRef} className={look.name} tabIndex={-1}>
                <bdi>{person.name}</bdi>
                {person.verified && <VerificationBadge kind="person" />}
              </h1>
              {location && <p className={look.place}>{location}</p>}
              <div className={look.marks}>
                <PlatformBadges
                  platformFounder={person.platformFounder}
                  platformAdministrator={person.platformAdministrator}
                />
                {stats && stats.businesses > 0 && person.workStatus !== "business_owner" && (
                  <span className={look.mark}>
                    <Icon name="shop" />
                    {t("Vlasnik")}
                  </span>
                )}
                {person.workStatus !== "not_specified" && (
                  <span
                    className={look.mark}
                    data-accent={person.workStatus === "open_to_collaboration" ? "" : undefined}
                  >
                    {t(workStatusLabels[person.workStatus])}
                  </span>
                )}
              </div>
            </div>
          </div>
          {blockedNote ? (
            <p className={look.note}>
              <Icon name="block" />
              <span>{blockedNote}</span>
            </p>
          ) : (
            <div className={look.actions}>
              {viewerId === person.id ? (
                <Link className="button" href={ownProfileHref}>
                  <Icon name="sliders" /> {t("Moj profil")}
                </Link>
              ) : viewerId === null ? (
                <>
                  <Link className="button button-primary" href={signIn}>
                    {t("Prijavi se za povezivanje")}
                  </Link>
                  {message}
                </>
              ) : relation === "accepted" ? (
                message
              ) : relation === "pending" && relationship?.direction === "incoming" ? (
                <>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={disabled}
                    onClick={() => act("accept")}
                  >
                    {t("Prihvati")}
                  </button>
                  {message}
                </>
              ) : relation === "pending" ? (
                <>
                  <button type="button" className="button" aria-disabled="true">
                    <Icon name="check" /> {t("Poslano")}
                  </button>
                  {message}
                </>
              ) : relationship ? (
                <>
                  <button
                    type="button"
                    className="button"
                    disabled={disabled}
                    onClick={() => act("request")}
                  >
                    <Icon name="plus" /> {t("Dodaj")}
                  </button>
                  {message}
                </>
              ) : (
                message
              )}
            </div>
          )}
          {(error || notice) && (
            <div className={look.status}>
              {error && (
                <div className={styles.error} role="alert">
                  <p>{error}</p>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy || loading}
                    onClick={() => (pending ? void send(pending) : void load())}
                  >
                    {pending ? t("Pokušaj ponovo") : t("Osvježi profil")}
                  </button>
                </div>
              )}
              {notice && (
                <p className={styles.notice} role="status">
                  {notice}
                </p>
              )}
            </div>
          )}
          <section className={look.about} aria-labelledby={`${tabId}-about`}>
            <h2 id={`${tabId}-about`}>{t("O meni")}</h2>
            <p dir="auto">{person.bio || t("Još nije ništa napisao o sebi.")}</p>
            {person.skills.length > 0 && (
              <p>
                <strong dir="auto">{person.skills.join(" · ")}</strong>
              </p>
            )}
          </section>
          {/* The person's published businesses; the server counts them, so a person without one
              shows none of this, as drawn. */}
          {(!stats || stats.businesses > 0) && (
            <div className={look.businesses}>
              <PublicPersonBusinesses
                key={person.id}
                personId={person.id}
                request={businessRequest}
                preview={preview}
                title={msg("Djelatnosti")}
              />
            </div>
          )}
          {!preview && other && (
            <div className={look.foot}>
              <Link className={look.flag} href={reportUrl("person", person.id)} prefetch={false}>
                <Icon name="shield" />
                {t("Prijavi profil")}
              </Link>
            </div>
          )}
          {options && (
            <Sheet
              open={sheet !== null}
              onClose={closeOptions}
              title={
                sheet === "block"
                  ? t("Blokiraj {ime}?", { ime: isolated })
                  : sheet === "unblock"
                    ? t("Odblokiraj {ime}?", { ime: isolated })
                    : sheet === "remove"
                      ? t("Ukloni {ime} iz prijatelja?", { ime: isolated })
                      : person.name
              }
              closeLabel={t("Zatvori")}
              onBack={sheet && sheet !== "rows" ? () => setSheet("rows") : undefined}
              backLabel={t("Nazad")}
            >
              {sheet === "block" || sheet === "unblock" || sheet === "remove" ? (
                <>
                  {sheet !== "remove" && (
                    <p className={look.sheetText}>
                      {sheet === "block"
                        ? t(
                            "Ova osoba ti više ne može slati poruke ni zahtjeve za prijateljstvo. Odblokiraš je u Profilu, pod „Blokirani korisnici”.",
                          )
                        : t("Ova osoba ti ponovo može slati poruke i zahtjeve za prijateljstvo.")}
                    </p>
                  )}
                  {block.error && sheet !== "remove" && (
                    <p className={look.sheetError} role="alert">
                      {block.error}
                    </p>
                  )}
                  <div className={look.sheetFoot}>
                    <button
                      type="button"
                      className="button-link"
                      disabled={block.busy}
                      onClick={() => setSheet("rows")}
                    >
                      {t("Odustani")}
                    </button>
                    {sheet === "remove" ? (
                      <button
                        type="button"
                        className="button button-danger"
                        disabled={disabled}
                        onClick={() => fromSheet("remove")}
                      >
                        {t("Ukloni prijatelja")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={`button ${sheet === "block" ? "button-danger" : "button-ink"}`}
                        disabled={block.busy || !block.state}
                        onClick={() => void confirmBlock()}
                      >
                        {sheet === "block" ? t("Blokiraj") : t("Potvrdi odblokiranje")}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className={look.rows}>
                  <Link href={reportUrl("person", person.id)} prefetch={false}>
                    <Icon name="shield" />
                    <span>{t("Prijavi profil")}</span>
                    <Icon name="chevron" className={look.rowGo} />
                  </Link>
                  {relation === "accepted" && (
                    <button type="button" disabled={disabled} onClick={() => setSheet("remove")}>
                      <Icon name="user" />
                      <span>{t("Ukloni prijatelja")}</span>
                      <Icon name="chevron" className={look.rowGo} />
                    </button>
                  )}
                  {relation === "pending" && relationship?.direction === "outgoing" && (
                    <button type="button" disabled={disabled} onClick={() => fromSheet("cancel")}>
                      <Icon name="close" />
                      <span>{t("Povuci zahtjev")}</span>
                      <Icon name="chevron" className={look.rowGo} />
                    </button>
                  )}
                  {relation === "pending" && relationship?.direction === "incoming" && (
                    <button type="button" disabled={disabled} onClick={() => fromSheet("decline")}>
                      <Icon name="close" />
                      <span>{t("Odbij zahtjev")}</span>
                      <Icon name="chevron" className={look.rowGo} />
                    </button>
                  )}
                  {block.state && (
                    <button
                      type="button"
                      data-tone={block.state.blockedByMe ? undefined : "danger"}
                      onClick={() => setSheet(block.state?.blockedByMe ? "unblock" : "block")}
                    >
                      <Icon name="block" />
                      <span>{block.state.blockedByMe ? t("Odblokiraj") : t("Blokiraj")}</span>
                      <Icon name="chevron" className={look.rowGo} />
                    </button>
                  )}
                  {block.error && !block.state && (
                    <p className={look.sheetError} role="alert">
                      {block.error}{" "}
                      <button type="button" className="button-link" onClick={block.retry}>
                        {t("Osvježi")}
                      </button>
                    </p>
                  )}
                </div>
              )}
            </Sheet>
          )}
        </article>
      )}
    </section>
  );
}
