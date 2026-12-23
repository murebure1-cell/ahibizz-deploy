"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  type AdminAccountApproval,
  type AdminAccountCounts,
  type AdminAccountPage,
  type AdminAccountQuery,
  adminAccountPath,
  adminAccountQuery,
  readAdminAccountDecision,
  readAdminAccountMail,
  readAdminAccountPage,
} from "../../lib/admin-accounts";
import {
  type AdminRequest,
  AdminRequestError,
  adminAccessDenied,
  adminActorRequest,
  browserAdminRequest,
  errorMessage,
  responseData,
} from "../../lib/admin-responses";
import { accountWarningsPath } from "../../lib/moderation";
import type { SafeAccountProfile } from "../../server/auth/accounts";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { profileInitials } from "../people/PersonalProfileCard";
import { AccountPackage } from "./AccountPackage";
import look from "./account-approvals.module.css";
import styles from "./admin.module.css";
import { ProfileVerification } from "./ProfileVerification";

export type AdminAccountRequest = AdminRequest;
type ReadState = { key: string; data: AdminAccountPage | null; loading: boolean; error: string };
const filters: {
  approval: AdminAccountApproval;
  label: string;
  empty: string;
  count: keyof AdminAccountCounts;
}[] = [
  { approval: "all", label: "Svi", empty: "Nema naloga.", count: "all" },
  {
    approval: "unverified",
    label: "E-mail nije potvrđen",
    empty: "Svi su potvrdili e-mail.",
    count: "unverified",
  },
  { approval: "active", label: "Aktivni", empty: "Nema aktivnih naloga.", count: "active" },
  {
    approval: "pending",
    label: "Na čekanju",
    empty: "Nema naloga na čekanju.",
    count: "pending",
  },
  {
    approval: "suspended",
    label: "Suspendovani",
    empty: "Nema suspendovanih naloga.",
    count: "suspended",
  },
];
const packageNames: Record<string, string> = {
  basic: "Basic",
  startup: "Startup",
  business: "Business",
};
/** "11. 12. 2026." without Intl, which has no Bosnian data on every device. */
function day(value: string): string {
  const date = new Date(value);
  return `${date.getDate()}. ${date.getMonth() + 1}. ${date.getFullYear()}.`;
}
function stateOf(account: SafeAccountProfile): { label: string; kind: string } {
  if (account.role === "owner") return { label: "Administracija", kind: "off" };
  if (account.approval === "suspended") return { label: "Suspendovan", kind: "bad" };
  if (!account.emailVerified) return { label: "E-mail nije potvrđen", kind: "wait" };
  if (account.approval === "pending") return { label: "Čeka odobrenje", kind: "wait" };
  return { label: "Aktivan", kind: "ok" };
}

type Props = {
  request?: AdminAccountRequest;
  expectedAccountId?: string;
  embedded?: boolean;
  /** "pending" when the screen is opened from an older link to the approval queue. */
  initialFilter?: AdminAccountApproval;
  active?: boolean;
};
export function AccountApprovals(props: Props) {
  return <ApprovalWorkspace key={props.expectedAccountId ?? "unavailable"} {...props} />;
}
function ApprovalWorkspace({
  request = browserAdminRequest,
  expectedAccountId,
  embedded = false,
  initialFilter = "all",
  active = true,
}: Props) {
  const initialView = adminAccountQuery(initialFilter, 1);
  const t = useT();
  const scopedRequest = useMemo(
    () => adminActorRequest(expectedAccountId, request),
    [expectedAccountId, request],
  );
  const [view, setView] = useState(initialView);
  const [search, setSearch] = useState("");
  const [inputError, setInputError] = useState("");
  const [read, setRead] = useState<ReadState>({
    key: adminAccountPath(initialView),
    data: null,
    loading: true,
    error: "",
  });
  const [pending, setPending] = useState<{ id: string; approval: "approved" | "suspended" } | null>(
    null,
  );
  const [notice, setNotice] = useState("");
  const [needsReview, setNeedsReview] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mail, setMail] = useState<"verification" | "password" | null>(null);
  const searchId = useId();
  const list = useRef<HTMLUListElement>(null);
  const panel = useRef<HTMLElement>(null);
  const live = useRef(false),
    authority = useRef(0),
    revision = useRef(0),
    readController = useRef<AbortController | null>(null),
    writeController = useRef<AbortController | null>(null),
    writing = useRef(false),
    reading = useRef(false),
    reviewRequired = useRef(false),
    api = useRef(scopedRequest),
    cache = useRef(new Map<string, AdminAccountPage>());
  const key = adminAccountPath(view);
  const currentKey = useRef(key);
  currentKey.current = key;
  api.current = scopedRequest;
  const data = read.key === key ? read.data : (cache.current.get(key) ?? null);
  const loading = read.key === key ? read.loading : !data;
  const error = read.key === key ? read.error : "";
  const filter = filters.find((item) => item.approval === view.approval) ?? filters[0];

  const clearPrivate = useCallback((failure?: unknown) => {
    authority.current++;
    revision.current++;
    readController.current?.abort();
    writeController.current?.abort();
    writeController.current = null;
    cache.current.clear();
    reading.current = false;
    writing.current = false;
    reviewRequired.current = Boolean(failure);
    setNeedsReview(Boolean(failure));
    setPending(null);
    setNotice("");
    setInputError("");
    setSearch("");
    setRead({
      key: currentKey.current,
      data: null,
      loading: false,
      error: failure ? errorMessage(failure) : "",
    });
  }, []);

  const load = useCallback(
    async (next: AdminAccountQuery, force = false) => {
      if (writing.current) return;
      readController.current?.abort();
      const current = ++revision.current;
      const nextKey = adminAccountPath(next);
      const cached = cache.current.get(nextKey) ?? null;
      if (cached && !force && !reviewRequired.current) {
        reading.current = false;
        setRead({ key: nextKey, data: cached, loading: false, error: "" });
        return;
      }
      const controller = new AbortController();
      const generation = authority.current,
        transport = scopedRequest;
      readController.current = controller;
      reading.current = true;
      setRead({ key: nextKey, data: cached, loading: true, error: "" });
      try {
        const response = await transport(nextKey, {
          signal: controller.signal,
          cache: "no-store",
          credentials: "same-origin",
          redirect: "error",
        });
        const body = await responseData(response);
        let result: AdminAccountPage;
        try {
          result = readAdminAccountPage(body, next);
        } catch {
          throw new AdminRequestError(502);
        }
        if (
          !live.current ||
          generation !== authority.current ||
          api.current !== transport ||
          controller.signal.aborted ||
          current !== revision.current ||
          currentKey.current !== nextKey
        )
          return;
        if (cache.current.size >= 12) {
          const oldest = cache.current.keys().next().value;
          if (oldest) cache.current.delete(oldest);
        }
        cache.current.set(nextKey, result);
        reviewRequired.current = false;
        setNeedsReview(false);
        setRead({ key: nextKey, data: result, loading: false, error: "" });
      } catch (failure) {
        if (!live.current || generation !== authority.current || api.current !== transport) return;
        if (adminAccessDenied(failure)) {
          clearPrivate(failure);
          return;
        }
        if (
          live.current &&
          !controller.signal.aborted &&
          current === revision.current &&
          currentKey.current === nextKey
        ) {
          setRead({
            key: nextKey,
            data: cached,
            loading: false,
            error: errorMessage(failure),
          });
        }
      } finally {
        if (
          live.current &&
          generation === authority.current &&
          api.current === transport &&
          current === revision.current
        )
          reading.current = false;
      }
    },
    [scopedRequest, clearPrivate],
  );

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      authority.current++;
      revision.current++;
      readController.current?.abort();
      writeController.current?.abort();
      cache.current.clear();
    };
  }, []);
  const previousApi = useRef(scopedRequest);
  useEffect(() => {
    if (previousApi.current === scopedRequest) return;
    previousApi.current = scopedRequest;
    clearPrivate();
  }, [scopedRequest, clearPrivate]);
  useEffect(() => {
    void load(view);
  }, [load, view]);

  function changeView(next: AdminAccountQuery) {
    if (writing.current) return;
    revision.current++;
    readController.current?.abort();
    reading.current = false;
    currentKey.current = adminAccountPath(next);
    setNotice("");
    setInputError("");
    setSearch(next.q);
    setView(next);
  }
  function searchAccounts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current) return;
    try {
      const next = adminAccountQuery(view.approval, 1, search);
      if (adminAccountPath(next) === key) {
        setSearch(next.q);
        setInputError("");
        setNotice("");
        void load(next, true);
      } else changeView(next);
    } catch {
      setInputError("Provjeri unesenu pretragu.");
    }
  }

  async function decide(target: SafeAccountProfile, approval: "approved" | "suspended") {
    if (
      writing.current ||
      reading.current ||
      reviewRequired.current ||
      error ||
      !data?.accounts.some((item) => item.id === target.id && item.approval === target.approval) ||
      target.role !== "member" ||
      target.approval === approval ||
      (approval === "approved" && !target.emailVerified)
    )
      return;
    writing.current = true;
    readController.current?.abort();
    const controller = new AbortController();
    const generation = authority.current,
      transport = scopedRequest;
    writeController.current = controller;
    const current = ++revision.current;
    setPending({ id: target.id, approval });
    setNotice("");
    setInputError("");
    let refresh = false;
    try {
      const response = await transport(`/api/admin/accounts/${encodeURIComponent(target.id)}`, {
        method: "PATCH",
        signal: controller.signal,
        credentials: "same-origin",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approval, expected: target.approval }),
      });
      const body = await responseData(response);
      try {
        readAdminAccountDecision(body, target.id, approval);
      } catch {
        throw new AdminRequestError(502);
      }
      if (
        !live.current ||
        generation !== authority.current ||
        api.current !== transport ||
        controller.signal.aborted ||
        current !== revision.current
      )
        return;
      cache.current.clear();
      setNotice(
        approval === "approved"
          ? target.approval === "suspended"
            ? "Nalog je ponovo aktivan."
            : "Nalog je odobren."
          : target.approval === "pending"
            ? "Prijava je odbijena."
            : "Nalog je suspendovan.",
      );
      refresh = true;
    } catch (failure) {
      if (!live.current || generation !== authority.current || api.current !== transport) return;
      if (adminAccessDenied(failure)) {
        clearPrivate(failure);
        return;
      }
      if (live.current && !controller.signal.aborted && current === revision.current) {
        cache.current.clear();
        reviewRequired.current = true;
        setNeedsReview(true);
        setRead({
          key,
          data: null,
          loading: false,
          error:
            failure instanceof AdminRequestError && failure.status === 409
              ? "Status naloga je izmijenjen. Osvježi listu."
              : "Odluka nije potvrđena. Osvježi naloge i provjeri stanje.",
        });
      }
    } finally {
      if (writeController.current === controller) {
        writeController.current = null;
        writing.current = false;
        if (
          live.current &&
          generation === authority.current &&
          api.current === transport &&
          current === revision.current
        ) {
          setPending(null);
          if (refresh) void load(view, true);
        }
      }
    }
  }

  async function sendMail(target: SafeAccountProfile, send: "verification" | "password") {
    if (writing.current || mail || target.role !== "member") return;
    if (send === "verification" && target.emailVerified) return;
    writing.current = true;
    const generation = authority.current,
      transport = scopedRequest;
    setMail(send);
    setNotice("");
    setInputError("");
    try {
      const response = await transport(`/api/admin/accounts/${encodeURIComponent(target.id)}`, {
        method: "PATCH",
        credentials: "same-origin",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ send }),
      });
      const body = await responseData(response);
      try {
        readAdminAccountMail(body, send);
      } catch {
        throw new AdminRequestError(502);
      }
      if (!live.current || generation !== authority.current) return;
      setNotice(
        send === "verification"
          ? `Novi link za potvrdu e-maila je poslan na ${target.email}.`
          : `Link za novu lozinku je poslan na ${target.email}.`,
      );
    } catch (failure) {
      if (!live.current || generation !== authority.current) return;
      if (adminAccessDenied(failure)) {
        clearPrivate(failure);
        return;
      }
      setInputError(
        failure instanceof AdminRequestError && failure.status === 409
          ? "Ova osoba je već potvrdila e-mail. Osvježi listu."
          : "E-mail nije poslan. Pokušaj ponovo za minut.",
      );
    } finally {
      writing.current = false;
      if (live.current && generation === authority.current) setMail(null);
    }
  }

  const disabled = pending !== null || mail !== null || loading || needsReview || !!error;
  const selected = data?.accounts.find((item) => item.id === selectedId) ?? null;
  const selectedDetail = selected ? data?.details[selected.id] : undefined;
  return (
    <section
      className={styles.card}
      aria-label={embedded ? "Članovi" : undefined}
      aria-labelledby={embedded ? undefined : "admin-approval-heading"}
    >
      <div className={embedded ? styles.cardToolbar : styles.cardHeading}>
        {!embedded && (
          <div>
            <h2 id="admin-approval-heading">Članovi</h2>
            <p>Svi nalozi na jednom mjestu.</p>
          </div>
        )}
        <button
          className={styles.secondary}
          type="button"
          onClick={() => {
            setNotice("");
            void load(view, true);
          }}
          disabled={loading || pending !== null || mail !== null}
        >
          Osvježi
        </button>
      </div>
      <form className={`${styles.accountSearch} ${look.search}`} onSubmit={searchAccounts}>
        <label htmlFor={searchId}>Pretraži članove</label>
        <div>
          <input
            id={searchId}
            type="search"
            value={search}
            maxLength={80}
            placeholder="Ime ili e-mail, u svim stanjima"
            disabled={pending !== null}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button className={styles.secondary} type="submit" disabled={pending !== null}>
            Pretraži
          </button>
          {(search || view.q) && (
            <button
              className={styles.secondary}
              type="button"
              aria-label="Poništi pretragu"
              disabled={pending !== null}
              onClick={() => changeView(adminAccountQuery(view.approval, 1))}
            >
              <Icon name="close" />
            </button>
          )}
        </div>
      </form>
      <fieldset className={`${styles.accountFilters} ${look.chips}`}>
        <legend>Stanje naloga</legend>
        {filters
          .filter(
            (item) =>
              item.approval !== "pending" ||
              view.approval === "pending" ||
              (data?.counts.pending ?? 0) > 0,
          )
          .map((item) => (
            <button
              key={item.approval}
              type="button"
              aria-pressed={view.approval === item.approval}
              disabled={pending !== null}
              onClick={() => changeView(adminAccountQuery(item.approval, 1, view.q))}
            >
              {item.label}
              {data && <span className={look.count}>{data.counts[item.count]}</span>}
            </button>
          ))}
      </fieldset>
      {(inputError || error) && (
        <p className={styles.error} role="alert">
          {inputError || error}
        </p>
      )}
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {!!data?.skipped && (
        <p className={styles.notice} role="status">
          {data.skipped === 1
            ? "Jedan nalog na ovoj strani nije prikazan jer ima neispravne podatke."
            : `${data.skipped} naloga na ovoj strani nisu prikazana jer imaju neispravne podatke.`}
        </p>
      )}
      {loading && <LoadingSkeleton label="Dohvaćanje naloga…" />}
      {data?.accounts.length === 0 && !loading && (
        <div className={styles.empty}>
          <Icon name="check" />
          <h3>{view.q ? "Nema rezultata pretrage." : filter?.empty}</h3>
        </div>
      )}
      {!!data?.accounts.length && (
        <div className={look.workspace}>
          <ul ref={list} className={look.list} aria-busy={loading}>
            {data.accounts.map((account) => {
              const state = stateOf(account);
              const detail = data.details[account.id];
              return (
                <li key={account.id}>
                  <button
                    type="button"
                    className={look.row}
                    aria-pressed={account.id === selectedId}
                    onClick={() => {
                      setSelectedId(account.id);
                      // On a phone the card stands under the list: bring it into view.
                      const card = panel.current;
                      if (card && list.current && card.offsetTop > list.current.offsetTop + 8)
                        requestAnimationFrame(() =>
                          card.scrollIntoView({ behavior: "smooth", block: "start" }),
                        );
                    }}
                  >
                    <span className={look.avatar} aria-hidden="true">
                      {profileInitials(account.name)}
                    </span>
                    <span className={look.whoText}>
                      <strong>{account.name}</strong>
                      <span>{account.email}</span>
                    </span>
                    <span className={look.pills}>
                      <span data-kind={state.kind}>{state.label}</span>
                    </span>
                    {detail && (
                      <span className={look.meta}>
                        {packageNames[detail.package]} · djelatnosti: {detail.businesses} ·{" "}
                        {day(detail.createdAt)}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <aside ref={panel} className={look.panel} aria-label="Član">
            {!selected ? (
              <p className={look.hint}>Izaberi člana da vidiš sve radnje za njega.</p>
            ) : (
              <>
                <div className={look.panelHead}>
                  <h3>{selected.name}</h3>
                  <span>{selected.email}</span>
                  {selectedDetail && <span>Registrovan {day(selectedDetail.createdAt)}</span>}
                </div>
                <p className={look.state} data-kind={stateOf(selected).kind}>
                  {selected.role === "owner"
                    ? "Nalog administracije. Ovdje se ne mijenja."
                    : selected.approval === "suspended"
                      ? "Nalog je suspendovan. Osoba se ne može prijaviti."
                      : !selected.emailVerified
                        ? "Nije potvrdio e-mail, pa se ne može prijaviti. Pošalji mu novi link."
                        : selected.approval === "pending"
                          ? "Čeka odobrenje. Nalog je otvoren prije 6. 12. 2026."
                          : "Aktivan nalog. E-mail je potvrđen."}
                </p>
                {selected.role === "member" && (
                  <div className={look.panelActions}>
                    {!selected.emailVerified && (
                      <button
                        className={styles.primary}
                        type="button"
                        disabled={disabled}
                        onClick={() => void sendMail(selected, "verification")}
                      >
                        {mail === "verification" ? "Šaljem…" : "Pošalji ponovo potvrdu e-maila"}
                      </button>
                    )}
                    <button
                      className={styles.secondary}
                      type="button"
                      disabled={disabled}
                      onClick={() => void sendMail(selected, "password")}
                    >
                      {mail === "password" ? "Šaljem…" : "Pošalji link za novu lozinku"}
                    </button>
                  </div>
                )}
                {selectedDetail && (
                  <dl className={look.facts}>
                    <div>
                      <dt>Članarina</dt>
                      <dd>{packageNames[selectedDetail.package]}</dd>
                    </div>
                    <div>
                      <dt>Djelatnosti</dt>
                      <dd>{selectedDetail.businesses}</dd>
                    </div>
                  </dl>
                )}
                <div className={`${styles.actions} ${look.actions}`}>
                  {expectedAccountId && active && (
                    <ProfileVerification
                      kind="person"
                      id={selected.id}
                      actorId={expectedAccountId}
                      request={request}
                      disabled={disabled}
                      canGrant={selected.emailVerified && selected.approval === "approved"}
                      onAccessDenied={clearPrivate}
                    />
                  )}
                  {selected.role === "member" && (
                    <>
                      {expectedAccountId && active && selected.approval === "approved" && (
                        <AccountPackage
                          id={selected.id}
                          actorId={expectedAccountId}
                          request={request}
                          disabled={disabled}
                          onAccessDenied={clearPrivate}
                        />
                      )}
                      <Link
                        className={styles.secondary}
                        href={accountWarningsPath(selected.id)}
                        prefetch={false}
                      >
                        {t("Opomene")}
                      </Link>
                      {selected.approval !== "approved" && (
                        <button
                          className={styles.primary}
                          type="button"
                          disabled={disabled || !selected.emailVerified}
                          onClick={() => void decide(selected, "approved")}
                        >
                          {pending?.id === selected.id && pending.approval === "approved"
                            ? "Čuvam…"
                            : selected.approval === "suspended"
                              ? "Vrati nalog"
                              : "Odobri"}
                        </button>
                      )}
                      {selected.approval !== "suspended" && (
                        <button
                          className={`${styles.secondary} ${look.dangerButton}`}
                          type="button"
                          disabled={disabled}
                          onClick={() => void decide(selected, "suspended")}
                        >
                          {pending?.id === selected.id && pending.approval === "suspended"
                            ? "Čuvam…"
                            : selected.approval === "pending"
                              ? "Odbij"
                              : "Suspenduj nalog"}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}
      {data && (view.page > 1 || data.hasMore) && (
        <nav className={styles.accountPagination} aria-label="Stranice naloga">
          <button
            className={styles.secondary}
            type="button"
            disabled={pending !== null || loading || view.page === 1}
            onClick={() => changeView(adminAccountQuery(view.approval, view.page - 1, view.q))}
          >
            Prethodna
          </button>
          <span>Stranica {view.page}</span>
          <button
            className={styles.secondary}
            type="button"
            disabled={pending !== null || loading || !data.hasMore || view.page === 1000}
            onClick={() => changeView(adminAccountQuery(view.approval, view.page + 1, view.q))}
          >
            Sljedeća
          </button>
        </nav>
      )}
    </section>
  );
}
