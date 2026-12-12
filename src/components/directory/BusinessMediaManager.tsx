"use client";

import Image from "next/image";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  type BusinessMediaAsset,
  type BusinessMediaKind,
  type BusinessMediaManifest,
  type BusinessMediaReceipt,
  businessMediaUrl,
  readBusinessMediaManifest,
  readBusinessMediaReceipt,
} from "../../lib/business-media";
import {
  BusinessMediaRequestError,
  businessMediaAccessDenied,
  businessMediaActorRequest,
  businessMediaError,
  businessMediaNeedsRecovery,
  businessMediaRequest,
} from "../../lib/business-media-client";
import { msg } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Row } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { BusinessLogo } from "./BusinessLogo";
import styles from "./business-media.module.css";

type ImageUrl = (
  businessId: string,
  asset: BusinessMediaAsset,
  area: "mine" | "public",
) => string | null;
type PendingMedia = {
  businessId: string;
  kind: BusinessMediaKind;
  slot: number;
  expectedVersion: number;
  key: string;
  method: "PUT" | "DELETE";
  file: File | null;
  uncertain?: boolean;
  receipt?: BusinessMediaReceipt;
};
const statuses = {
  draft: msg("Nacrt"),
  pending: msg("Na pregledu"),
  published: msg("Objavljeno"),
  archived: msg("Arhivirano"),
};
function safeImage(value: string | null): string | null {
  if (!value || value.includes("\\") || [...value].some((char) => char.charCodeAt(0) <= 32))
    return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (value.startsWith("blob:") && typeof window !== "undefined") {
    try {
      if (new URL(value).origin === window.location.origin) return value;
    } catch {
      return null;
    }
  }
  return null;
}
function UploadButton({
  label,
  disabled,
  onFile,
}: {
  label: string;
  disabled: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null),
    id = useId();
  return (
    <>
      <input
        ref={input}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled}
        hidden
        aria-label={label}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) onFile(file);
        }}
      />
      <button
        type="button"
        className={styles.secondary}
        disabled={disabled}
        aria-controls={id}
        onClick={() => input.current?.click()}
      >
        {label}
      </button>
    </>
  );
}

export function BusinessMediaManager({
  businessId,
  businessTitle,
  active = true,
  preview = false,
  request = businessMediaRequest,
  imageUrl = businessMediaUrl,
  onChanged,
  onBack,
  expectedAccountId,
  onAccessDenied,
  bare = false,
}: {
  businessId: string;
  businessTitle: string;
  active?: boolean;
  preview?: boolean;
  request?: typeof businessMediaRequest;
  imageUrl?: ImageUrl;
  onChanged?: (manifest: BusinessMediaManifest) => void;
  onBack?: () => void;
  expectedAccountId?: string;
  onAccessDenied?: (failure: unknown) => void;
  /** Inside a sub-screen (account/SubScreen) that carries the title and the way back. */
  bare?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const [manifest, setManifest] = useState<BusinessMediaManifest | null>(null),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState<PendingMedia | null>(null),
    [loginRequired, setLoginRequired] = useState(false),
    // The gallery photo whose sheet of actions is open, and its step that asks before deleting.
    [chosen, setChosen] = useState<number | null>(null),
    [confirming, setConfirming] = useState(false),
    [copying, setCopying] = useState(false);
  const replacement = useRef<HTMLInputElement>(null),
    // An action taken in the sheet is confirmed where the person is looking, not only up the page.
    sayDone = useRef(false);
  const scopedRequest = useMemo(
    () => businessMediaActorRequest(expectedAccountId, request),
    [expectedAccountId, request],
  );
  const api = useRef(scopedRequest),
    changed = useRef(onChanged),
    deniedCallback = useRef(onAccessDenied),
    actor = useRef(expectedAccountId),
    accessEpoch = useRef(0),
    pendingRef = useRef<PendingMedia | null>(null),
    currentId = useRef(businessId),
    read = useRef<AbortController | null>(null),
    revision = useRef(0),
    writing = useRef(false),
    writeToken = useRef(0),
    live = useRef(false);
  api.current = scopedRequest;
  changed.current = onChanged;
  deniedCallback.current = onAccessDenied;
  actor.current = expectedAccountId;
  currentId.current = businessId;
  const clearDeniedAccess = useCallback(
    (failure: unknown) => {
      if (!businessMediaAccessDenied(failure)) return false;
      const command = pendingRef.current;
      const recovery =
        command && (command.uncertain || command.receipt || writing.current)
          ? { ...command, uncertain: true }
          : null;
      accessEpoch.current++;
      revision.current++;
      writeToken.current++;
      read.current?.abort();
      writing.current = false;
      pendingRef.current = recovery;
      setManifest(null);
      setPending(recovery);
      setBusy(false);
      setLoading(false);
      setNotice("");
      setLoginRequired(true);
      setError(t(businessMediaError(failure)));
      deniedCallback.current?.(failure);
      return true;
    },
    [t],
  );
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      accessEpoch.current++;
      revision.current++;
      read.current?.abort();
    };
  }, []);
  const load = useCallback(async () => {
    if (writing.current) return;
    if (preview && request === businessMediaRequest) {
      setError(t("Fotografije nisu dostupne u ovom prikazu."));
      return;
    }
    read.current?.abort();
    const controller = new AbortController(),
      current = ++revision.current,
      access = accessEpoch.current,
      expectedActor = expectedAccountId,
      transport = api.current;
    read.current = controller;
    setLoading(true);
    setError("");
    try {
      const result = await transport(`mine/${encodeURIComponent(businessId)}`, {
        signal: controller.signal,
      });
      const next = readBusinessMediaManifest(result.manifest);
      if (next.businessId !== businessId) throw new Error("invalid_media_business");
      if (
        !live.current ||
        api.current !== transport ||
        actor.current !== expectedActor ||
        access !== accessEpoch.current ||
        controller.signal.aborted ||
        current !== revision.current
      )
        return;
      setManifest(next);
      setLoginRequired(false);
      changed.current?.(next);
      return next;
    } catch (failure) {
      if (
        !live.current ||
        api.current !== transport ||
        actor.current !== expectedActor ||
        access !== accessEpoch.current
      )
        return;
      if (clearDeniedAccess(failure)) return;
      if (live.current && !controller.signal.aborted && current === revision.current) {
        if (
          failure instanceof BusinessMediaRequestError &&
          [401, 403, 404].includes(failure.status)
        )
          setManifest(null);
        setError(t(businessMediaError(failure)));
      }
    } finally {
      if (
        live.current &&
        api.current === transport &&
        actor.current === expectedActor &&
        access === accessEpoch.current &&
        current === revision.current
      )
        setLoading(false);
    }
  }, [businessId, preview, request, expectedAccountId, clearDeniedAccess, t]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: A different business or preview boundary discards that workspace's local view.
  useEffect(() => {
    setManifest(null);
    setPending(null);
    pendingRef.current = null;
    setNotice("");
    setError("");
    setBusy(false);
    setLoginRequired(false);
    accessEpoch.current++;
    writeToken.current++;
    writing.current = false;
    return () => {
      revision.current++;
      read.current?.abort();
    };
  }, [businessId, preview, scopedRequest]);
  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  async function send(intent: PendingMedia) {
    if (
      writing.current ||
      !active ||
      intent.businessId !== businessId ||
      (preview && request === businessMediaRequest)
    )
      return;
    writing.current = true;
    const token = ++writeToken.current,
      access = accessEpoch.current,
      expectedActor = expectedAccountId,
      transport = api.current;
    read.current?.abort();
    revision.current++;
    setBusy(true);
    setError("");
    setNotice("");
    setPending(intent);
    pendingRef.current = intent;
    let refreshConflict = false;
    try {
      const receipt =
        intent.receipt ??
        readBusinessMediaReceipt(
          (
            await transport(
              `mine/${encodeURIComponent(intent.businessId)}/${intent.kind}/${intent.slot}`,
              {
                method: intent.method,
                headers: {
                  "If-Match": `"${intent.expectedVersion}"`,
                  "Idempotency-Key": intent.key,
                  ...(intent.file ? { "Content-Type": intent.file.type } : {}),
                },
                ...(intent.file ? { body: intent.file } : {}),
              },
            )
          ).receipt,
        );
      if (
        receipt.businessId !== intent.businessId ||
        receipt.kind !== intent.kind ||
        receipt.slot !== intent.slot ||
        receipt.businessVersion !== intent.expectedVersion + 1 ||
        (intent.method === "PUT"
          ? receipt.mediaVersion !== receipt.businessVersion
          : receipt.mediaVersion !== null)
      )
        throw new Error("unconfirmed_media_write");
      if (
        !live.current ||
        api.current !== transport ||
        actor.current !== expectedActor ||
        access !== accessEpoch.current ||
        token !== writeToken.current
      )
        return;
      const acknowledged = { ...intent, receipt };
      pendingRef.current = acknowledged;
      setPending(acknowledged);
      // The idempotent receipt proves the command, never the current publication state.
      const fresh = readBusinessMediaManifest(
        (await transport(`mine/${encodeURIComponent(intent.businessId)}`)).manifest,
      );
      if (fresh.businessId !== intent.businessId || fresh.businessVersion < receipt.businessVersion)
        throw new Error("unconfirmed_current_media");
      if (
        live.current &&
        api.current === transport &&
        actor.current === expectedActor &&
        access === accessEpoch.current &&
        token === writeToken.current &&
        currentId.current === intent.businessId
      ) {
        setManifest(fresh);
        changed.current?.(fresh);
        setPending(null);
        pendingRef.current = null;
        setLoginRequired(false);
        const done =
          fresh.status === "pending" || fresh.pendingMedia
            ? t("Izmjene su poslane na pregled.")
            : t("Fotografije su ažurirane.");
        setNotice(done);
        if (sayDone.current) toast(done);
      }
    } catch (failure) {
      if (
        live.current &&
        api.current === transport &&
        actor.current === expectedActor &&
        access === accessEpoch.current &&
        token === writeToken.current &&
        currentId.current === intent.businessId
      ) {
        const command = pendingRef.current?.key === intent.key ? pendingRef.current : intent;
        const recover = businessMediaNeedsRecovery(command, failure);
        const recovery = recover ? { ...command, uncertain: true } : null;
        pendingRef.current = recovery;
        setPending(recovery);
        if (clearDeniedAccess(failure)) return;
        setError(t(businessMediaError(failure)));
        if (
          failure instanceof BusinessMediaRequestError &&
          failure.status >= 400 &&
          failure.status < 500 &&
          !recover
        ) {
          setPending(null);
          if ([401, 403, 404].includes(failure.status)) setManifest(null);
          refreshConflict = failure.status === 409;
        }
      }
    } finally {
      sayDone.current = false;
      if (
        api.current === transport &&
        actor.current === expectedActor &&
        access === accessEpoch.current &&
        token === writeToken.current
      ) {
        writing.current = false;
        if (live.current && currentId.current === intent.businessId) setBusy(false);
        if (refreshConflict && live.current && currentId.current === intent.businessId) void load();
      }
    }
  }
  function act(kind: BusinessMediaKind, slot: number, file: File | null) {
    if (!manifest || writing.current || pending || !active || manifest.status === "archived")
      return;
    if (
      file &&
      (!file.size ||
        file.size > 4 * 1024 * 1024 ||
        !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    ) {
      setError(
        file.size > 4 * 1024 * 1024
          ? t("Izaberi fotografiju do 4 MB.")
          : t("Izaberi ispravnu JPG, PNG ili WebP fotografiju."),
      );
      return;
    }
    void send({
      businessId,
      kind,
      slot,
      expectedVersion: manifest.businessVersion,
      key: crypto.randomUUID(),
      method: file ? "PUT" : "DELETE",
      file,
    });
  }
  const disabled =
    !active ||
    busy ||
    loading ||
    copying ||
    pending !== null ||
    !manifest ||
    manifest.status === "archived";
  const source = (asset: BusinessMediaAsset | null) =>
    asset ? safeImage(imageUrl(businessId, asset, "mine")) : null;
  const chosenAsset = manifest?.gallery.find((asset) => asset.slot === chosen) ?? null;
  function closeSheet() {
    setChosen(null);
    setConfirming(false);
  }
  /** What the sheet does goes through the same write as the buttons, then says it is done. */
  function fromSheet(kind: BusinessMediaKind, slot: number, file: File | null) {
    closeSheet();
    sayDone.current = true;
    act(kind, slot, file);
    if (!writing.current) sayDone.current = false;
  }
  /**
   * The chosen gallery photo becomes the cover: the stored picture is read and sent to the cover's
   * own place, where the server cuts it to the cover's shape, as it does with any picked file.
   */
  async function makeCover(asset: BusinessMediaAsset) {
    const url = source(asset);
    if (!url || disabled) return;
    setCopying(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
      const blob = response.ok ? await response.blob() : null;
      if (!blob || !["image/jpeg", "image/png", "image/webp"].includes(blob.type))
        throw new Error("photo_unavailable");
      fromSheet("cover", 0, new File([blob], "naslovna", { type: blob.type }));
    } catch {
      closeSheet();
      setError(t("Fotografija nije postavljena kao naslovna. Pokušaj ponovo."));
    } finally {
      setCopying(false);
    }
  }
  const nextSlot = Array.from({ length: 8 }, (_, index) => index + 1).find(
    (slot) => !manifest?.gallery.some((asset) => asset.slot === slot),
  );
  const initials = businessTitle
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toLocaleUpperCase("bs");
  return (
    <>
      <section
        className={styles.workspace}
        aria-label={loginRequired ? t("Fotografije") : `Fotografije: ${businessTitle}`}
      >
        {!bare && (
          <header className={styles.header}>
            <div>
              <p className={styles.eyebrow}>{t("FOTOGRAFIJE")}</p>
              <h2>{loginRequired ? t("Fotografije") : businessTitle}</h2>
            </div>
            {onBack && (
              <button
                type="button"
                className={styles.secondary}
                disabled={busy || pending !== null}
                onClick={onBack}
              >
                <Icon name="arrow" />
                {t("Nazad")}
              </button>
            )}
          </header>
        )}
        {manifest && (
          <p className={styles.status}>
            {t("Status profila:")} <strong>{t(statuses[manifest.status])}</strong>
            {manifest.pendingMedia && " · Fotografije na pregledu"}
          </p>
        )}
        {manifest?.status === "archived" && (
          <p className={styles.notice}>{t("Prvo vrati djelatnost iz arhive.")}</p>
        )}
        {error && (
          <div role="alert" className={styles.error}>
            <p>{error}</p>
            {!pending && (
              <button
                type="button"
                className={styles.secondary}
                disabled={busy || loading || !active}
                onClick={() => void load()}
              >
                {t("Učitaj trenutno stanje")}
              </button>
            )}
          </div>
        )}
        {pending && !busy && (
          <div role="status" className={styles.notice}>
            <p>{t("Prethodna izmjena još nije potvrđena.")}</p>
            <button
              type="button"
              className={styles.secondary}
              disabled={!active}
              onClick={() => void send(pending)}
            >
              {t("Ponovi isti zahtjev")}
            </button>
          </div>
        )}
        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}
        {!manifest && loading && (
          <p role="status" className={styles.empty}>
            {t("Otvaram fotografije…")}
          </p>
        )}
        {manifest && (
          <>
            <div className={styles.brandGrid}>
              <section className={styles.card} aria-label={t("Logotip djelatnosti")}>
                <h3>{t("Logotip")}</h3>
                <div className={styles.logo}>
                  {source(manifest.logo) ? (
                    <BusinessLogo
                      src={source(manifest.logo) as string}
                      alt={`Logotip: ${businessTitle}`}
                      monogram={initials}
                      sizes="132px"
                    />
                  ) : (
                    <span aria-hidden="true">{initials}</span>
                  )}
                </div>
                <div className={styles.actions}>
                  <UploadButton
                    label={manifest.logo ? t("Promijeni logotip") : t("Odaberi logotip")}
                    disabled={disabled}
                    onFile={(file) => act("logo", 0, file)}
                  />
                  {manifest.logo && (
                    <button
                      type="button"
                      className={styles.remove}
                      disabled={disabled}
                      onClick={() => act("logo", 0, null)}
                    >
                      {t("Ukloni logotip")}
                    </button>
                  )}
                </div>
              </section>
              <section className={styles.card} aria-label={t("Naslovna fotografija")}>
                <h3>{t("Naslovna fotografija")}</h3>
                <div className={styles.cover}>
                  {source(manifest.cover) ? (
                    <Image
                      src={source(manifest.cover) as string}
                      alt={`Naslovna fotografija: ${businessTitle}`}
                      width={1600}
                      height={600}
                      unoptimized
                    />
                  ) : (
                    <Image
                      src="/brand/ahi-logo-white.svg"
                      alt="AhiBizz"
                      width={150}
                      height={40}
                      unoptimized
                    />
                  )}
                </div>
                <div className={styles.actions}>
                  <UploadButton
                    label={manifest.cover ? t("Promijeni naslovnu") : t("Odaberi naslovnu")}
                    disabled={disabled}
                    onFile={(file) => act("cover", 0, file)}
                  />
                  {manifest.cover && (
                    <button
                      type="button"
                      className={styles.remove}
                      disabled={disabled}
                      onClick={() => act("cover", 0, null)}
                    >
                      {t("Ukloni naslovnu")}
                    </button>
                  )}
                </div>
              </section>
            </div>
            <section className={styles.card} aria-label={t("Galerija djelatnosti")}>
              <div className={styles.galleryHeading}>
                <h3>{t("Galerija")}</h3>
                <p>{t("Do 8 fotografija · JPG, PNG ili WebP · do 4 MB")}</p>
              </div>
              <div className={styles.gallery}>
                {manifest.gallery.map((asset) => (
                  <figure key={asset.slot} className={styles.galleryItem}>
                    <button
                      type="button"
                      className={styles.photo}
                      aria-haspopup="dialog"
                      aria-label={t("Radnje za fotografiju {n}", { n: asset.slot })}
                      disabled={disabled}
                      onClick={() => {
                        setConfirming(false);
                        setChosen(asset.slot);
                      }}
                    >
                      {source(asset) && (
                        <Image
                          src={source(asset) as string}
                          alt={`Fotografija ${asset.slot}: ${businessTitle}`}
                          width={asset.width}
                          height={asset.height}
                          unoptimized
                        />
                      )}
                      <span className={styles.more} aria-hidden="true">
                        <Icon name="more" />
                      </span>
                    </button>
                    <figcaption>Fotografija {asset.slot}</figcaption>
                  </figure>
                ))}
                {nextSlot && (
                  <div className={styles.addPhoto}>
                    <Icon name="shop" />
                    <UploadButton
                      label={t("Dodaj fotografiju")}
                      disabled={disabled}
                      onFile={(file) => act("gallery", nextSlot, file)}
                    />
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </section>
      {/*
        The chosen photo's actions (fifth version; Airbnb's photo sheet as the model). It stands
        beside the workspace, whose own rules size every icon and button inside it.
      */}
      <Sheet
        open={chosenAsset !== null}
        onClose={closeSheet}
        title={
          confirming
            ? t("Obrisati fotografiju?")
            : t("Fotografija {n}", { n: chosenAsset?.slot ?? chosen ?? 1 })
        }
        closeLabel={t("Zatvori")}
        onBack={confirming ? () => setConfirming(false) : undefined}
        backLabel={t("Nazad")}
      >
        {chosenAsset && !confirming && (
          <>
            {source(chosenAsset) && (
              <Image
                className={styles.sheetPhoto}
                src={source(chosenAsset) as string}
                alt=""
                width={chosenAsset.width}
                height={chosenAsset.height}
                unoptimized
              />
            )}
            <div className={styles.sheetRows}>
              <Row
                icon="star"
                title={t("Postavi kao naslovnu")}
                sub={
                  manifest?.cover
                    ? t("Zamjenjuje sadašnju naslovnu fotografiju.")
                    : t("Naslovna se vidi na vrhu profila djelatnosti.")
                }
                end={copying ? <span className={styles.wait}>{t("Slanje…")}</span> : <span />}
                disabled={disabled}
                onClick={() => void makeCover(chosenAsset)}
              />
              <Row
                icon="swap"
                title={t("Zamijeni fotografiju")}
                end={<span />}
                disabled={disabled}
                onClick={() => replacement.current?.click()}
              />
              <Row
                icon="trash"
                tone="danger"
                title={t("Obriši fotografiju")}
                end={<span />}
                disabled={disabled}
                onClick={() => setConfirming(true)}
              />
            </div>
            <input
              ref={replacement}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              aria-label={t("Zamijeni fotografiju")}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) fromSheet("gallery", chosenAsset.slot, file);
              }}
            />
          </>
        )}
        {chosenAsset && confirming && (
          <>
            <p className={styles.sheetText}>
              {t("Fotografija se uklanja iz galerije i sa svega što je pokazuje.")}
            </p>
            <button
              type="button"
              className="button button-danger button-block"
              disabled={disabled}
              onClick={() => fromSheet("gallery", chosenAsset.slot, null)}
            >
              {t("Obriši")}
            </button>
            <button
              type="button"
              className="button button-soft button-block"
              onClick={() => setConfirming(false)}
            >
              {t("Odustani")}
            </button>
          </>
        )}
      </Sheet>
    </>
  );
}
