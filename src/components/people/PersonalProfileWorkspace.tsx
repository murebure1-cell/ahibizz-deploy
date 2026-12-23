"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type ProfileVisibility, readProfileVisibility } from "../../lib/connections";
import {
  ConnectionRequestError,
  connectionAccountRequest,
  connectionError,
  connectionRequest,
} from "../../lib/connections-client";
import { shareDockAccount } from "../../lib/header-access";
import {
  type PersonalProfile,
  type PersonalProfileFields,
  type ProfileImageKind,
  profileImageUrl,
} from "../../lib/people";
import {
  ProfileRequestError,
  peopleAccountRequest,
  peopleRequest,
  profileError,
  readPersonalProfile,
} from "../../lib/people-client";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { SuccessMark } from "../ui/SuccessMark";
import { PersonalProfileCard } from "./PersonalProfileCard";
import { PersonalProfileEditor } from "./PersonalProfileEditor";
import styles from "./workspace.module.css";

type WorkspaceProps = {
  active?: boolean;
  expectedAccountId?: string;
  request?: typeof peopleRequest;
  connectionsRequest?: typeof connectionRequest;
  publicHref?: (id: string) => string;
  photoUrl?: string | null;
  coverUrl?: string | null;
  onProfileChanged?: (profile: PersonalProfile) => void;
  onAccessDenied?: () => void;
  onBusinesses?: () => void;
  /**
   * "Moj profil" itself is the account's start (AccountSummary); this pane only edits. The old
   * profile card is not shown, so the person never sees two profiles.
   */
  editOnly?: boolean;
  /** Leaving the editor in edit-only mode (Odustani). */
  onDone?: () => void;
};

export function PersonalProfileWorkspace(props: WorkspaceProps) {
  const boundary = useMemo(
    () => ({
      expectedAccountId: props.expectedAccountId,
      request: props.request,
      connectionsRequest: props.connectionsRequest,
    }),
    [props.expectedAccountId, props.request, props.connectionsRequest],
  );
  const mounted = useRef({ boundary, key: 0 });
  if (mounted.current.boundary !== boundary)
    mounted.current = { boundary, key: mounted.current.key + 1 };
  return <ProfileWorkspace key={mounted.current.key} {...props} />;
}

function accessDenied(failure: unknown): boolean {
  return (
    (failure instanceof ProfileRequestError || failure instanceof ConnectionRequestError) &&
    [401, 403].includes(failure.status)
  );
}

function ProfileWorkspace({
  active = true,
  expectedAccountId,
  request = peopleRequest,
  connectionsRequest = connectionRequest,
  publicHref,
  photoUrl,
  coverUrl,
  onProfileChanged,
  onAccessDenied,
  onBusinesses,
  editOnly = false,
  onDone,
}: WorkspaceProps) {
  const t = useT();
  const [profile, setProfile] = useState<PersonalProfile | null>(null),
    [editing, setEditing] = useState(false),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [blocked, setBlocked] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [visibility, setVisibility] = useState<ProfileVisibility | null>(null);
  const socialApi = useRef(connectionsRequest),
    pendingVisibility = useRef<{
      isPublic: boolean;
      expectedVersion: number;
      idempotencyKey: string;
    } | null>(null);
  socialApi.current = connectionsRequest;
  const api = useRef(request),
    changed = useRef(onProfileChanged),
    revision = useRef(0),
    authorityRevision = useRef(0),
    readController = useRef<AbortController | null>(null),
    writing = useRef(false),
    live = useRef(false);
  api.current = request;
  changed.current = onProfileChanged;
  const denied = useRef(onAccessDenied);
  denied.current = onAccessDenied;
  const readProfile = useCallback(
    (path: string, options?: RequestInit) =>
      peopleAccountRequest(api.current, expectedAccountId, path, options),
    [expectedAccountId],
  );
  const readSocial = useCallback(
    (path: string, options?: RequestInit) =>
      connectionAccountRequest(socialApi.current, expectedAccountId, path, options),
    [expectedAccountId],
  );
  const clearPrivate = useCallback(() => {
    authorityRevision.current++;
    revision.current++;
    readController.current?.abort();
    setProfile(null);
    setVisibility(null);
    setEditing(false);
    setNotice("");
    setLoading(false);
    setBlocked(true);
    setRequiresLogin(true);
    pendingVisibility.current = null;
    denied.current?.();
  }, []);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      authorityRevision.current++;
      revision.current++;
      readController.current?.abort();
    };
  }, []);
  const load = useCallback(
    async (discard = false) => {
      readController.current?.abort();
      const controller = new AbortController(),
        current = ++revision.current,
        authority = authorityRevision.current;
      readController.current = controller;
      setLoading(true);
      setError("");
      try {
        const [data, social] = await Promise.all([
          readProfile("me", { signal: controller.signal }),
          readSocial("visibility", { signal: controller.signal }),
        ]);
        if (!live.current || authority !== authorityRevision.current) return;
        const next = readPersonalProfile(data.profile);
        const state = readProfileVisibility(social.visibility);
        if (next.id !== expectedAccountId)
          throw new ProfileRequestError(401, "ACCOUNT_IDENTITY_CHANGED");
        if (state.profileVersion !== next.version)
          throw new ProfileRequestError(409, "VERSION_CONFLICT");
        if (!live.current || controller.signal.aborted || current !== revision.current) return;
        setProfile(next);
        setVisibility(state);
        setRequiresLogin(false);
        changed.current?.(next);
        if (discard) {
          setEditing(false);
          setBlocked(false);
          setNotice("");
          pendingVisibility.current = null;
        }
      } catch (failure) {
        if (!live.current || authority !== authorityRevision.current) return;
        // A same-account denial remains authoritative after a newer read/write aborts this read.
        if (accessDenied(failure)) {
          clearPrivate();
          setError(t(profileError(failure)));
        } else if (!controller.signal.aborted && current === revision.current) {
          setError(t(profileError(failure)));
        }
      } finally {
        if (live.current && authority === authorityRevision.current && current === revision.current)
          setLoading(false);
      }
    },
    [expectedAccountId, readProfile, readSocial, clearPrivate, t],
  );
  useEffect(() => {
    if (active && !profile && !requiresLogin) void load();
  }, [active, load, profile, requiresLogin]);

  async function mutate(
    options: RequestInit,
    intent?: { fields?: PersonalProfileFields; kind?: ProfileImageKind; remove?: boolean },
  ) {
    if (!active || !profile || writing.current || blocked) throw new Error("profile_not_ready");
    writing.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const before = profile,
      authority = authorityRevision.current;
    try {
      const path = intent?.kind ? `me/media/${intent.kind}` : "me";
      revision.current++;
      readController.current?.abort();
      setLoading(false);
      const result = await readProfile(path, options);
      if (!live.current || authority !== authorityRevision.current) return;
      const next = readPersonalProfile(result.profile);
      if (next.id !== before.id || next.version !== before.version + 1)
        throw new Error("unconfirmed_profile_write");
      if (
        intent?.fields &&
        Object.entries(intent.fields).some(
          ([key, value]) =>
            JSON.stringify(next[key as keyof PersonalProfileFields]) !== JSON.stringify(value),
        )
      )
        throw new Error("unconfirmed_profile_fields");
      if (intent?.kind) {
        const imageVersion = intent.kind === "photo" ? next.photoVersion : next.coverVersion;
        if (intent.remove ? imageVersion !== null : imageVersion !== next.version)
          throw new Error("unconfirmed_profile_image");
      }
      if (live.current && authority === authorityRevision.current) {
        setProfile(next);
        setVisibility((current) =>
          current ? { ...current, profileVersion: next.version } : current,
        );
        changed.current?.(next);
        if (intent?.kind === "photo") shareDockAccount({ photo: profileImageUrl(next, "photo") });
        if (intent?.fields) {
          setEditing(false);
          setNotice(t("Profil je sačuvan."));
        }
      }
    } catch (failure) {
      if (live.current && authority === authorityRevision.current) {
        if (accessDenied(failure)) clearPrivate();
        setError(t(profileError(failure)));
        if (
          !(failure instanceof ProfileRequestError) ||
          failure.status === 408 ||
          failure.status === 409 ||
          failure.status >= 500
        )
          setBlocked(true);
      }
      throw failure;
    } finally {
      writing.current = false;
      if (live.current) setBusy(false);
    }
  }
  const save = (fields: PersonalProfileFields) =>
    mutate(
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, expectedVersion: profile?.version }),
      },
      { fields },
    );
  const upload = (kind: ProfileImageKind, file: File) =>
    mutate(
      {
        method: "PUT",
        headers: { "Content-Type": file.type, "If-Match": `"${profile?.version}"` },
        body: file,
      },
      { kind },
    );
  const remove = (kind: ProfileImageKind) =>
    mutate(
      { method: "DELETE", headers: { "If-Match": `"${profile?.version}"` } },
      { kind, remove: true },
    );
  async function changeVisibility() {
    if (!active || !profile || !visibility || writing.current || editing) return;
    writing.current = true;
    revision.current++;
    readController.current?.abort();
    setLoading(false);
    setBusy(true);
    setError("");
    setNotice("");
    const authority = authorityRevision.current;
    const input = pendingVisibility.current ?? {
      isPublic: !visibility.isPublic,
      expectedVersion: profile.version,
      idempotencyKey: crypto.randomUUID(),
    };
    pendingVisibility.current = input;
    try {
      const data = await readSocial("visibility", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!live.current || authority !== authorityRevision.current) return;
      const next = readProfileVisibility(data.visibility);
      if (next.isPublic !== input.isPublic || next.profileVersion !== input.expectedVersion + 1)
        throw new Error("unconfirmed_visibility");
      // A receipt confirms this command, not the current state after another tab's edit.
      const [savedProfile, savedVisibility] = await Promise.all([
        readProfile("me"),
        readSocial("visibility"),
      ]);
      if (!live.current || authority !== authorityRevision.current) return;
      const updated = readPersonalProfile(savedProfile.profile),
        current = readProfileVisibility(savedVisibility.visibility);
      if (
        updated.id !== profile.id ||
        updated.version !== current.profileVersion ||
        updated.version < next.profileVersion
      )
        throw new Error("unconfirmed_current_visibility");
      if (live.current && authority === authorityRevision.current) {
        setVisibility(current);
        setProfile(updated);
        changed.current?.(updated);
        setBlocked(false);
        setNotice(
          current.isPublic ? t("Profil je sada javno dostupan.") : t("Profil je sada privatan."),
        );
      }
      pendingVisibility.current = null;
    } catch (failure) {
      if (!live.current || authority !== authorityRevision.current) return;
      if (
        failure instanceof ConnectionRequestError &&
        failure.status < 500 &&
        failure.status !== 408
      )
        pendingVisibility.current = null;
      if (live.current) {
        if (accessDenied(failure)) clearPrivate();
        setError(t(connectionError(failure)));
        setBlocked(true);
      }
    } finally {
      writing.current = false;
      if (live.current) setBusy(false);
    }
  }
  return (
    <section className={styles.workspace} aria-label={t("Moj profil")}>
      {error && (
        <div role="alert" className={styles.error}>
          <p>{error}</p>
          <button type="button" disabled={busy || loading} onClick={() => void load(true)}>
            {t("Učitaj sačuvani profil")}
          </button>
        </div>
      )}
      {notice && <SuccessMark compact status as="h3" title={notice} className={styles.notice} />}
      {loading && !profile && (
        <p role="status" className={styles.loading}>
          {t("Otvaram profil…")}
        </p>
      )}
      {profile &&
        (editing || editOnly ? (
          <PersonalProfileEditor
            profile={profile}
            busy={busy || blocked}
            onSave={save}
            onCancel={() => {
              setEditing(false);
              setError("");
              if (editOnly) onDone?.();
            }}
            onUploadPhoto={(file) => upload("photo", file)}
            onUploadCover={(file) => upload("cover", file)}
            onRemovePhoto={() => remove("photo")}
            onRemoveCover={() => remove("cover")}
            photoUrl={photoUrl}
            coverUrl={coverUrl}
          >
            {visibility && visibilityRow()}
          </PersonalProfileEditor>
        ) : (
          <PersonalProfileCard
            profile={profile}
            photoUrl={photoUrl}
            coverUrl={coverUrl}
            onEdit={() => {
              if (busy || blocked) return;
              setEditing(true);
              setNotice("");
            }}
            onBusinesses={onBusinesses}
          />
        ))}
      {profile && visibility && !editing && !editOnly && visibilityBox()}
    </section>
  );
  /** The public profile switch as a row under the fields, as drawn for Uredi profil. */
  function visibilityRow() {
    if (!profile || !visibility) return null;
    return (
      <div className={styles.visibilityRow}>
        <Icon name="globe" />
        <span>
          <strong>{t("Javni profil")}</strong>
          <small>
            {visibility.isPublic
              ? t("Drugi te mogu pronaći među ljudima")
              : t("Profil vidiš samo ti.")}
          </small>
        </span>
        <button
          type="button"
          role="switch"
          aria-label={t("Javni profil")}
          aria-checked={visibility.isPublic}
          disabled={busy || (blocked && !pendingVisibility.current)}
          onClick={() => void changeVisibility()}
        >
          <span className={styles.visibilitySwitch} aria-hidden="true" />
        </button>
      </div>
    );
  }
  function visibilityBox() {
    if (!profile || !visibility) return null;
    return (
      <div className={styles.visibility}>
        <div>
          <h2>{t("Vidljivost profila")}</h2>
          <p>
            {visibility.isPublic
              ? t("Tvoj profil se može pronaći među ljudima.")
              : t("Profil vidiš samo ti.")}
          </p>
        </div>
        <button
          type="button"
          aria-label={t("Javni profil")}
          aria-pressed={visibility.isPublic}
          aria-description={
            pendingVisibility.current && !busy ? t("Ponovi potvrdu prethodne promjene.") : undefined
          }
          disabled={busy || (blocked && !pendingVisibility.current)}
          onClick={() => void changeVisibility()}
        >
          <span className={styles.visibilitySwitch} aria-hidden="true" />
          <span>
            Javni profil
            {pendingVisibility.current && !busy && <small>{t("Ponovi potvrdu")}</small>}
          </span>
        </button>
        {visibility.isPublic && (
          <Link href={publicHref?.(profile.id) ?? `/ljudi/${encodeURIComponent(profile.id)}`}>
            {t("Pogledaj javni profil")}
          </Link>
        )}
      </div>
    );
  }
}
