"use client";
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { adminBusinessPath, contentBack, reviewReportsPath } from "../../lib/admin-navigation";
import { accountDate } from "../../lib/display-date";
import {
  createReviewsAdminApi,
  type ReviewModerationItem,
  type ReviewModerationPage,
  type ReviewsAdminApi,
  ReviewsClientError,
  type ReviewVersionInput,
  reviewProofPath,
} from "../../lib/reviews";
import { AdminHead, AdminState } from "../admin/AdminScreen";
import { CaseHead, caseStyles } from "../admin/CaseCard";
import styles from "../admin/content-admin.module.css";
import { ConfirmButton } from "../ConfirmButton";
import { panel } from "../ui/Panel";

type Command = { id: string; input: ReviewVersionInput & { hidden: boolean; reason: string } };
type PrivateReason = { accountId: string; reviewId: string; version: number; reason: string };
export function ReviewsAdmin({
  api: provided,
  expectedAccountId,
  active = true,
}: {
  api?: ReviewsAdminApi;
  expectedAccountId: string;
  active?: boolean;
}) {
  const api = useMemo(() => provided ?? createReviewsAdminApi(), [provided]),
    [data, setData] = useState<ReviewModerationPage | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [reason, setReason] = useState(""),
    [selected, setSelected] = useState<ReviewModerationItem | null>(null),
    [pending, setPending] = useState<Command | null>(null);
  const epoch = useRef(0),
    current = useRef({ expectedAccountId, active }),
    inFlight = useRef<symbol | null>(null),
    writing = useRef<symbol | null>(null),
    readController = useRef<AbortController | null>(null),
    pageNumber = useRef(1),
    stashedReason = useRef<PrivateReason | null>(null),
    privateState = useRef({ data, selected, reason, pending }),
    scope = useRef({ api, expectedAccountId });
  current.current = { expectedAccountId, active };
  privateState.current = { data, selected, reason, pending };
  function valid(run: number) {
    return (
      epoch.current === run &&
      current.current.active &&
      current.current.expectedAccountId === expectedAccountId
    );
  }
  function accept(value: ReviewModerationPage) {
    if (value.accountId !== expectedAccountId)
      throw new ReviewsClientError("ACCOUNT_IDENTITY_CHANGED", 401);
    setData(value);
    pageNumber.current = value.page;
    stashedReason.current = null;
    setSelected(null);
    setPending(null);
    setReason("");
  }
  function failure(error: unknown) {
    if (error instanceof ReviewsClientError && (error.status === 401 || error.status === 403)) {
      setData(null);
      stashedReason.current = null;
      setSelected(null);
      setPending(null);
      setReason("");
      setError("Pristup administraciji nije dostupan. Prijavi se ponovo.");
    } else
      setError(
        error instanceof ReviewsClientError && error.code === "VERSION_CONFLICT"
          ? "Recenzija je izmijenjena. Osvježi prikaz."
          : "Izmjena nije potvrđena. Pokušaj ponovo.",
      );
  }
  useLayoutEffect(() => {
    let mounted = true;
    if (scope.current.api !== api || scope.current.expectedAccountId !== expectedAccountId) {
      stashedReason.current = null;
      pageNumber.current = 1;
    }
    scope.current = { api, expectedAccountId };
    function conceal(synchronous = true) {
      const state = privateState.current;
      if (writing.current || state.pending) stashedReason.current = null;
      else if (state.data && state.data.accountId === expectedAccountId && state.selected) {
        stashedReason.current = {
          accountId: state.data.accountId,
          reviewId: state.selected.id,
          version: state.selected.version,
          reason: state.reason,
        };
      }
      const run = ++epoch.current;
      readController.current?.abort();
      readController.current = null;
      inFlight.current = null;
      writing.current = null;
      const clear = () => {
        setData(null);
        setSelected(null);
        setReason("");
        setPending(null);
        setBusy(false);
        setError("");
      };
      // Conceal before native lifecycle events return; layout activation clears before paint.
      if (synchronous) flushSync(clear);
      else clear();
      return run;
    }
    function revalidate(synchronous = true) {
      const run = conceal(synchronous);
      if (!active || document.visibilityState === "hidden") return;
      const controller = new AbortController(),
        token = Symbol();
      readController.current = controller;
      inFlight.current = token;
      setBusy(true);
      void api
        .list(pageNumber.current, expectedAccountId, controller.signal)
        .then((value) => {
          if (
            !mounted ||
            controller.signal.aborted ||
            !current.current.active ||
            current.current.expectedAccountId !== expectedAccountId ||
            run !== epoch.current
          )
            return;
          if (value.accountId !== expectedAccountId)
            throw new ReviewsClientError("ACCOUNT_IDENTITY_CHANGED", 401);
          const draft = stashedReason.current;
          stashedReason.current = null;
          setData(value);
          pageNumber.current = value.page;
          const restored =
            draft?.accountId === value.accountId
              ? value.items.find(
                  (item) => item.id === draft.reviewId && item.version === draft.version,
                )
              : undefined;
          setSelected(restored ?? null);
          setReason(restored ? (draft?.reason ?? "") : "");
        })
        .catch((error) => {
          if (
            !mounted ||
            controller.signal.aborted ||
            !current.current.active ||
            current.current.expectedAccountId !== expectedAccountId ||
            run !== epoch.current
          )
            return;
          if (error instanceof ReviewsClientError && (error.status === 401 || error.status === 403))
            stashedReason.current = null;
          setError(
            error instanceof ReviewsClientError && (error.status === 401 || error.status === 403)
              ? "Pristup administraciji nije dostupan. Prijavi se ponovo."
              : "Recenzije trenutno nisu dostupne.",
          );
        })
        .finally(() => {
          if (readController.current === controller) readController.current = null;
          if (inFlight.current === token) inFlight.current = null;
          if (mounted && run === epoch.current) setBusy(false);
        });
    }
    const hide = () => conceal(),
      show = () => revalidate(),
      visibility = () => {
        if (document.visibilityState === "hidden") conceal();
        else revalidate();
      };
    revalidate(false);
    if (active) {
      window.addEventListener("blur", hide);
      window.addEventListener("pagehide", hide);
      window.addEventListener("focus", show);
      window.addEventListener("pageshow", show);
      document.addEventListener("visibilitychange", visibility);
    }
    return () => {
      mounted = false;
      epoch.current++;
      readController.current?.abort();
      readController.current = null;
      inFlight.current = null;
      writing.current = null;
      window.removeEventListener("blur", hide);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("focus", show);
      window.removeEventListener("pageshow", show);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [api, expectedAccountId, active]);
  async function load(page = 1) {
    if (inFlight.current || busy || !active) return;
    const token = Symbol();
    inFlight.current = token;
    const controller = new AbortController();
    readController.current = controller;
    const run = epoch.current;
    setBusy(true);
    setError("");
    try {
      const value = await api.list(page, expectedAccountId, controller.signal);
      if (valid(run)) accept(value);
    } catch (error) {
      if (valid(run)) failure(error);
    } finally {
      if (readController.current === controller) readController.current = null;
      if (inFlight.current === token) inFlight.current = null;
      if (valid(run)) setBusy(false);
    }
  }
  async function moderate() {
    if (
      !selected ||
      !data ||
      data.accountId !== expectedAccountId ||
      inFlight.current ||
      busy ||
      !active ||
      !reason.trim()
    )
      return;
    const token = Symbol();
    inFlight.current = token;
    writing.current = token;
    const run = epoch.current,
      command = pending ?? {
        id: selected.id,
        input: {
          hidden: !selected.hidden,
          reason: reason.trim(),
          expectedVersion: selected.version,
          idempotencyKey: crypto.randomUUID(),
        },
      };
    setPending(command);
    setBusy(true);
    setError("");
    let controller: AbortController | undefined;
    try {
      await api.moderate(command.id, command.input, expectedAccountId);
      if (!valid(run)) return;
      controller = new AbortController();
      readController.current = controller;
      const next = await api.list(data.page, expectedAccountId, controller.signal);
      if (valid(run)) accept(next);
    } catch (error) {
      if (valid(run)) {
        failure(error);
        if (error instanceof ReviewsClientError && error.status < 500) setPending(null);
      }
    } finally {
      if (readController.current === controller) readController.current = null;
      if (writing.current === token) writing.current = null;
      if (inFlight.current === token) inFlight.current = null;
      if (valid(run)) setBusy(false);
    }
  }
  /**
   * A proof decision or the deletion of a guest's review on request (migration 0072); the list
   * is read again afterwards, like after hiding.
   */
  async function act(write: () => Promise<void>) {
    if (!data || data.accountId !== expectedAccountId || inFlight.current || busy || !active)
      return;
    const token = Symbol();
    inFlight.current = token;
    writing.current = token;
    const run = epoch.current;
    setBusy(true);
    setError("");
    let controller: AbortController | undefined;
    try {
      await write();
      if (!valid(run)) return;
      controller = new AbortController();
      readController.current = controller;
      const next = await api.list(data.page, expectedAccountId, controller.signal);
      if (valid(run)) accept(next);
    } catch (error) {
      if (valid(run)) failure(error);
    } finally {
      if (readController.current === controller) readController.current = null;
      if (writing.current === token) writing.current = null;
      if (inFlight.current === token) inFlight.current = null;
      if (valid(run)) setBusy(false);
    }
  }
  if (!active) return null;
  const visible = data?.accountId === expectedAccountId ? data : null;
  const locked = busy || pending !== null;
  const reload = () => void load(visible?.page ?? 1);
  return (
    <>
      <AdminHead title="Recenzije" back={contentBack}>
        <Link href={reviewReportsPath} prefetch={false} className={panel.quiet}>
          Prijavljene recenzije
        </Link>
        <button type="button" disabled={busy} className={panel.quiet} onClick={reload}>
          Osvježi
        </button>
      </AdminHead>
      {!visible ? (
        <AdminState of={{ data: null, error, loading: busy, reload }} rows={4} />
      ) : (
        error && (
          <p role="alert" className={panel.error}>
            {error}
          </p>
        )
      )}
      {visible?.items.length === 0 && (
        <div className={panel.list}>
          <p className={panel.empty}>Nema recenzija.</p>
        </div>
      )}
      <div className={styles.cards}>
        {visible?.items.map((item) => (
          <article className={panel.card} key={item.id}>
            <CaseHead
              title={item.businessTitle}
              sub={
                <>
                  <span role="img" aria-label={`${item.rating} od 5`}>
                    {"★".repeat(item.rating)}
                    {"☆".repeat(5 - item.rating)}
                  </span>{" "}
                  <bdi>{item.author.name}</bdi>
                  {item.guest &&
                    `, ${item.guest.confirmed ? "gost, email potvrđen" : "gost, čeka potvrdu emaila"}`}
                  {item.visitDate && ` · Posjeta ${accountDate(`${item.visitDate}T12:00:00Z`)}`}
                  {item.hidden && (
                    <>
                      {" · "}
                      <span className={panel.tone} data-tone="warn">
                        Skrivena
                      </span>
                    </>
                  )}
                  {item.withdrawn && " · Povučena"}
                </>
              }
              href={adminBusinessPath(item.businessId)}
              link="Otvori djelatnost"
            />
            <p className={styles.words} dir="auto">
              {item.text}
            </p>
            {item.reply && (
              <blockquote className={caseStyles.quote}>
                <p>Odgovor vlasnika</p>
                <p dir="auto">{item.reply}</p>
              </blockquote>
            )}
            {item.proof && (
              <div className={styles.actions}>
                <a
                  className={panel.link}
                  href={reviewProofPath(item.id)}
                  target="_blank"
                  rel="noopener"
                >
                  {item.proof.decision === "accepted"
                    ? "Uz dokaz"
                    : item.proof.decision === "rejected"
                      ? "Dokaz odbijen"
                      : "Dokaz čeka odluku"}
                </a>
                {item.proof.decision === null && (
                  <>
                    <button
                      type="button"
                      disabled={locked}
                      className={panel.quiet}
                      onClick={() =>
                        void act(() => api.decideProof(item.id, true, expectedAccountId))
                      }
                    >
                      Prihvati dokaz
                    </button>
                    <button
                      type="button"
                      disabled={locked}
                      className={panel.quiet}
                      onClick={() =>
                        void act(() => api.decideProof(item.id, false, expectedAccountId))
                      }
                    >
                      Odbij dokaz
                    </button>
                  </>
                )}
              </div>
            )}
            {selected?.id === item.id ? (
              <form
                className={styles.form}
                onSubmit={(e) => {
                  e.preventDefault();
                  void moderate();
                }}
              >
                <label className={panel.field}>
                  <span>
                    {item.hidden ? "Zašto se recenzija vraća" : "Zašto se recenzija skriva"}
                  </span>
                  <textarea
                    className={panel.input}
                    required
                    maxLength={500}
                    value={reason}
                    disabled={locked}
                    onChange={(e) => setReason(e.target.value)}
                    rows={2}
                  />
                </label>
                <div className={styles.actions}>
                  <button type="submit" disabled={busy || !reason.trim()} className={panel.main}>
                    {pending
                      ? "Pokušaj ponovo"
                      : item.hidden
                        ? "Vrati recenziju"
                        : "Sakrij recenziju"}
                  </button>
                  <button
                    type="button"
                    disabled={locked}
                    className={panel.quiet}
                    onClick={() => setSelected(null)}
                  >
                    Odustani
                  </button>
                </div>
              </form>
            ) : (
              <div className={styles.actions}>
                <button
                  type="button"
                  disabled={locked}
                  className={panel.quiet}
                  onClick={() => {
                    setSelected(item);
                    setReason("");
                  }}
                >
                  {item.hidden ? "Vrati recenziju" : "Sakrij recenziju"}
                </button>
                {item.guest && (
                  <ConfirmButton
                    className={panel.danger}
                    disabled={locked}
                    title="Obriši recenziju gosta?"
                    description="Briše se zauvijek, s dokazom, odgovorom vlasnika i prijavama. Radi se samo na zahtjev gosta."
                    confirmLabel="Obriši recenziju"
                    onConfirm={() => void act(() => api.deleteGuest(item.id, expectedAccountId))}
                  >
                    Obriši na zahtjev
                  </ConfirmButton>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
      {visible && (visible.page > 1 || visible.hasMore) && (
        <nav aria-label="Stranice recenzija" className={panel.pager}>
          <span>Strana {visible.page}</span>
          <span>
            <button
              type="button"
              className={panel.quiet}
              disabled={busy || visible.page === 1}
              onClick={() => void load(visible.page - 1)}
            >
              Prethodna
            </button>
            <button
              type="button"
              className={panel.quiet}
              disabled={busy || !visible.hasMore}
              onClick={() => void load(visible.page + 1)}
            >
              Sljedeća
            </button>
          </span>
        </nav>
      )}
    </>
  );
}
