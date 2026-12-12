"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AdminAccountApproval,
  type AdminAccountCounts,
  type AdminAccountPage,
  type AdminAccountQuery,
  accountMatchesFilter,
  adminAccountPath,
  adminAccountQuery,
  readAdminAccountDecision,
  readAdminAccountMail,
  readAdminAccountPage,
} from "../../lib/admin-accounts";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { accountWarningsPath } from "../../lib/moderation";
import { isPackageId, packageName } from "../../lib/packages";
import type { SafeAccountProfile } from "../../server/auth/accounts";
import { ConfirmButton } from "../ConfirmButton";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { AccountPackage } from "./AccountPackage";
import {
  AdminTable,
  Avatar,
  Chip,
  Empty,
  ErrorBox,
  Facts,
  kit,
  Note,
  Pills,
  SearchField,
  SidePanel,
  SkeletonRows,
  State,
  type Tone,
  Who,
} from "./AdminKit";
import { ProfileVerification } from "./ProfileVerification";
import {
  type AdminRequest,
  AdminRequestError,
  adminAccessDenied,
  adminActorRequest,
  browserAdminRequest,
  errorMessage,
  responseData,
} from "./responses";

export type AdminAccountRequest = AdminRequest;
type ReadState = { key: string; data: AdminAccountPage | null; loading: boolean; error: string };
const filters: {
  approval: AdminAccountApproval;
  label: string;
  empty: string;
  count: keyof AdminAccountCounts;
}[] = [
  { approval: "all", label: msg("Svi"), empty: msg("Nema naloga."), count: "all" },
  {
    approval: "unverified",
    label: msg("E-mail nije potvrđen"),
    empty: msg("Svi su potvrdili e-mail."),
    count: "unverified",
  },
  {
    approval: "active",
    label: msg("Aktivni"),
    empty: msg("Nema aktivnih naloga."),
    count: "active",
  },
  {
    approval: "pending",
    label: msg("Na čekanju"),
    empty: msg("Nema naloga na čekanju."),
    count: "pending",
  },
  {
    approval: "suspended",
    label: msg("Suspendovani"),
    empty: msg("Nema suspendovanih naloga."),
    count: "suspended",
  },
];
/** "11. 12. 2026." without Intl, which has no Bosnian data on every device. */
function day(value: string): string {
  const date = new Date(value);
  return `${date.getDate()}. ${date.getMonth() + 1}. ${date.getFullYear()}.`;
}
const planName = (id: string) => (isPackageId(id) ? packageName(id) : id);
/** Where a member stands, in the words and tones of the list and the card. */
function stateOf(account: SafeAccountProfile): [Tone | undefined, string] {
  if (account.role === "owner") return [undefined, msg("Administracija")];
  if (account.approval === "suspended") return ["error", msg("Suspendovan")];
  if (!account.emailVerified) return ["wait", msg("E-mail nije potvrđen")];
  if (account.approval === "pending") return ["wait", msg("Čeka odobrenje")];
  return ["ok", msg("Aktivan")];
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
  const [openId, setOpenId] = useState<string | null>(null);
  const [typed, setTyped] = useState(false);
  const [mail, setMail] = useState<"verification" | "password" | null>(null);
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

  function changeView(next: AdminAccountQuery, keepInput = false) {
    if (writing.current) return;
    revision.current++;
    readController.current?.abort();
    reading.current = false;
    currentKey.current = adminAccountPath(next);
    setNotice("");
    setInputError("");
    if (!keepInput) setSearch(next.q);
    setView(next);
  }
  // The search follows the typing after a short pause, as in the prototype; Enter searches at once.
  // biome-ignore lint/correctness/useExhaustiveDependencies: changeView reads the latest state.
  useEffect(() => {
    if (!typed) return;
    const timer = window.setTimeout(() => {
      setTyped(false);
      try {
        const next = adminAccountQuery(view.approval, 1, search);
        if (adminAccountPath(next) !== key) changeView(next, true);
      } catch {
        setInputError(msg("Provjeri unesenu pretragu."));
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [typed, search, view.approval, key]);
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
      setInputError(msg("Provjeri unesenu pretragu."));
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
        t(
          approval === "approved"
            ? target.approval === "suspended"
              ? "Nalog je ponovo aktivan."
              : "Nalog je odobren."
            : target.approval === "pending"
              ? "Prijava je odbijena."
              : "Nalog je suspendovan.",
        ),
      );
      // A member who leaves the list (a queue such as "Čeka odobrenje") hands the panel to the next
      // one (Airbnb „Sljedeće”); in a list she stays in, her card stays open with the new state.
      const stays = accountMatchesFilter({ ...target, approval }, view.approval);
      setOpenId((open) => {
        if (open !== target.id || stays) return open;
        const list = data?.accounts ?? [];
        const at = list.findIndex((item) => item.id === target.id);
        return list[at + 1]?.id ?? list[at - 1]?.id ?? null;
      });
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
              ? msg("Status naloga je izmijenjen. Osvježi listu.")
              : msg("Odluka nije potvrđena. Osvježi naloge i provjeri stanje."),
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
          ? t("Novi link za potvrdu e-maila je poslan na {email}.", { email: target.email })
          : t("Link za novu lozinku je poslan na {email}.", { email: target.email }),
      );
    } catch (failure) {
      if (!live.current || generation !== authority.current) return;
      if (adminAccessDenied(failure)) {
        clearPrivate(failure);
        return;
      }
      setInputError(
        failure instanceof AdminRequestError && failure.status === 409
          ? msg("Ova osoba je već potvrdila e-mail. Osvježi listu.")
          : msg("E-mail nije poslan. Pokušaj ponovo za minut."),
      );
    } finally {
      writing.current = false;
      if (live.current && generation === authority.current) setMail(null);
    }
  }

  const disabled = pending !== null || mail !== null || loading || needsReview || !!error;
  const accounts = data?.accounts ?? [];
  const openIndex = openId ? accounts.findIndex((item) => item.id === openId) : -1;
  const opened = openIndex >= 0 ? accounts[openIndex] : undefined;
  const [shown, setShown] = useState<SafeAccountProfile | undefined>(opened);
  useEffect(() => {
    if (opened) setShown(opened);
  }, [opened]);
  const card = opened ?? shown;
  const cardDetail = card ? data?.details[card.id] : undefined;
  const emailChip = (account: SafeAccountProfile) =>
    account.emailVerified ? (
      <Chip tone="ok" icon="check">
        {t("Email potvrđen")}
      </Chip>
    ) : (
      <Chip tone="wait">{t("Email nije potvrđen")}</Chip>
    );
  const membership = (account: SafeAccountProfile) => {
    const detail = data?.details[account.id];
    if (!detail) return "";
    return `${planName(detail.package)} · ${t(
      bosnianForm(
        detail.businesses,
        msg("{count} djelatnost"),
        msg("{count} djelatnosti"),
        msg("{count} djelatnosti"),
      ),
      { count: detail.businesses },
    )}`;
  };
  const saving = (account: SafeAccountProfile, approval: "approved" | "suspended") =>
    pending?.id === account.id && pending.approval === approval;
  /** Odobri, Vrati, Odbij and Suspenduj, as the integration decides them; the card's foot. */
  function actions(account: SafeAccountProfile) {
    if (account.role !== "member") return null;
    const name = account.name;
    return (
      <>
        {account.approval !== "suspended" && (
          <ConfirmButton
            className={`button ${kit.dangerOutline}`}
            disabled={disabled}
            title={
              account.approval === "pending"
                ? t("Odbiti nalog {ime}?", { ime: name })
                : t("Suspendovati nalog {ime}?", { ime: name })
            }
            description={
              account.approval === "pending"
                ? t(
                    "Osoba ne ulazi u aplikaciju i ne može dodati djelatnost. Odluku možeš kasnije promijeniti.",
                  )
                : t("Osoba ne ulazi u aplikaciju dok nalog ponovo ne aktiviraš.")
            }
            confirmLabel={account.approval === "pending" ? t("Odbij nalog") : t("Suspenduj nalog")}
            onConfirm={() => void decide(account, "suspended")}
          >
            {saving(account, "suspended")
              ? t("Spremanje…")
              : account.approval === "pending"
                ? t("Odbij")
                : t("Suspenduj nalog")}
          </ConfirmButton>
        )}
        {account.approval !== "approved" && (
          <button
            className="button button-primary"
            type="button"
            disabled={disabled || !account.emailVerified}
            title={account.emailVerified ? undefined : t("Email nije potvrđen")}
            onClick={() => void decide(account, "approved")}
          >
            <Icon name="check" />
            {saving(account, "approved")
              ? t("Spremanje…")
              : account.approval === "suspended"
                ? t("Vrati nalog")
                : t("Odobri nalog")}
          </button>
        )}
      </>
    );
  }
  const emptyState = view.q ? (
    <Empty
      icon="search"
      title={t("Ništa ne odgovara pretrazi.")}
      text={t("Provjeri slova ili pretraži po drugom dijelu imena.")}
      action={
        <button
          type="button"
          className="button button-small"
          onClick={() => changeView(adminAccountQuery(view.approval, 1))}
        >
          {t("Očisti pretragu")}
        </button>
      }
    />
  ) : (
    <Empty icon="user" title={t(filter?.empty ?? "Nema naloga.")} />
  );
  return (
    <section aria-label={embedded ? t("Članovi") : undefined}>
      {!embedded && <h2 className={kit.sr}>{t("Članovi")}</h2>}
      <div className={kit.toolbar}>
        <Pills
          label={t("Stanje naloga")}
          row
          value={view.approval}
          onChange={(approval) => {
            if (pending === null) changeView(adminAccountQuery(approval, 1, view.q));
          }}
          items={filters
            .filter(
              (item) =>
                item.approval !== "pending" ||
                view.approval === "pending" ||
                (data?.counts.pending ?? 0) > 0,
            )
            .map((item) => ({
              id: item.approval,
              label: t(item.label),
              count: data ? data.counts[item.count] : undefined,
            }))}
        />
        <form className={kit.searchForm} onSubmit={searchAccounts}>
          <SearchField
            label={t("Ime ili e-mail, u svim stanjima")}
            value={search}
            maxLength={80}
            disabled={pending !== null}
            onChange={(value) => {
              setSearch(value);
              setTyped(true);
            }}
          />
        </form>
      </div>
      {view.approval === "pending" && (
        <div style={{ marginBottom: "var(--space-5)" }}>
          <Note>
            {t(
              "Novi nalozi su aktivni odmah. Ovdje čekaju samo nalozi otvoreni prije 6. 12. 2026.",
            )}
          </Note>
        </div>
      )}
      {inputError && (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <Note tone="error" icon="warning" role="alert">
            {t(inputError)}
          </Note>
        </div>
      )}
      {notice && (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <Note tone="ok" icon="check" role="status">
            {notice}
          </Note>
        </div>
      )}
      {!!data?.skipped && (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <Note tone="wait" icon="warning" role="status">
            {data.skipped === 1
              ? t("Jedan nalog na ovoj strani nije prikazan jer ima neispravne podatke.")
              : t("{n} naloga na ovoj strani nisu prikazana jer imaju neispravne podatke.", {
                  n: data.skipped,
                })}
          </Note>
        </div>
      )}
      {error ? (
        <ErrorBox
          text={t(error)}
          retryLabel={t("Osvježi")}
          onRetry={() => {
            setNotice("");
            void load(view, true);
          }}
        />
      ) : loading && !data ? (
        <SkeletonRows count={4} />
      ) : accounts.length === 0 ? (
        emptyState
      ) : (
        <AdminTable
          label={t("Članovi")}
          busy={loading}
          selected={openId}
          onOpen={setOpenId}
          columns={[
            { label: t("Član") },
            { label: t("Članarina") },
            { label: t("Stanje") },
            { label: t("Registrovan") },
          ]}
          rows={accounts.map((account) => {
            const [tone, state] = stateOf(account);
            const detail = data?.details[account.id];
            return {
              key: account.id,
              name: account.name,
              first: (
                <Who name={account.name} sub={account.email} onOpen={() => setOpenId(account.id)} />
              ),
              cells: [
                [membership(account) || "—", t("Članarina")],
                [
                  <State key="s" tone={tone}>
                    {t(state)}
                  </State>,
                  t("Stanje"),
                ],
                [detail ? day(detail.createdAt) : "—", t("Registrovan")],
              ],
            };
          })}
        />
      )}
      {data && (view.page > 1 || data.hasMore) && (
        <nav className={kit.pager} aria-label={t("Stranice naloga")}>
          <button
            className="button button-small"
            type="button"
            disabled={pending !== null || loading || view.page === 1}
            onClick={() => changeView(adminAccountQuery(view.approval, view.page - 1, view.q))}
          >
            {t("Prethodna")}
          </button>
          <span>{t("Stranica {n}", { n: view.page })}</span>
          <button
            className="button button-small"
            type="button"
            disabled={pending !== null || loading || !data.hasMore || view.page === 1000}
            onClick={() => changeView(adminAccountQuery(view.approval, view.page + 1, view.q))}
          >
            {t("Sljedeća")}
          </button>
        </nav>
      )}
      <SidePanel
        open={opened !== undefined}
        label={
          opened
            ? t("{label}, {i} od {n}", {
                label: t(filter?.label ?? "Članovi"),
                i: openIndex + 1,
                n: accounts.length,
              })
            : null
        }
        onClose={() => setOpenId(null)}
        onPrevious={openIndex > 0 ? () => setOpenId(accounts[openIndex - 1]?.id ?? null) : null}
        onNext={
          openIndex >= 0 && openIndex < accounts.length - 1
            ? () => setOpenId(accounts[openIndex + 1]?.id ?? null)
            : null
        }
        footer={card ? actions(card) : null}
      >
        {card && (
          <div key={card.id}>
            <div className={`${kit.who} ${kit.person}`}>
              <Avatar name={card.name} size={64} />
              <div className={kit.whoText}>
                <State tone={stateOf(card)[0]}>{t(stateOf(card)[1])}</State>
                <h2>
                  <bdi>{card.name}</bdi>
                </h2>
                <p className={kit.panelSub}>
                  <bdi>{card.email}</bdi>
                </p>
              </div>
            </div>
            <div className={kit.panelBlock}>
              <Note
                tone={
                  card.approval === "suspended"
                    ? "error"
                    : card.role === "member" && (!card.emailVerified || card.approval === "pending")
                      ? "wait"
                      : undefined
                }
                icon={card.approval === "suspended" || !card.emailVerified ? "warning" : "info"}
              >
                {card.role === "owner"
                  ? t("Nalog administracije. Ovdje se ne mijenja.")
                  : card.approval === "suspended"
                    ? t("Nalog je suspendovan. Osoba se ne može prijaviti.")
                    : !card.emailVerified
                      ? t("Nije potvrdio e-mail, pa se ne može prijaviti. Pošalji mu novi link.")
                      : card.approval === "pending"
                        ? t("Čeka odobrenje. Nalog je otvoren prije 6. 12. 2026.")
                        : t("Aktivan nalog. E-mail je potvrđen.")}
              </Note>
            </div>
            <div className={kit.panelBlock}>
              <Facts
                rows={[
                  [t("Email"), emailChip(card)],
                  ...(cardDetail
                    ? ([
                        [t("Članarina"), planName(cardDetail.package)],
                        [t("Djelatnosti"), String(cardDetail.businesses)],
                        [t("Registrovan"), day(cardDetail.createdAt)],
                      ] as [string, string][])
                    : []),
                ]}
              />
            </div>
            {card.role === "member" && (
              <div className={kit.panelBlock}>
                <div className={kit.stack}>
                  {!card.emailVerified && (
                    <button
                      className="button button-block"
                      type="button"
                      disabled={disabled}
                      onClick={() => void sendMail(card, "verification")}
                    >
                      <Icon name="mail" />
                      {mail === "verification" ? t("Šaljem…") : t("Pošalji ponovo potvrdu e-maila")}
                    </button>
                  )}
                  <button
                    className="button button-block"
                    type="button"
                    disabled={disabled}
                    onClick={() => void sendMail(card, "password")}
                  >
                    <Icon name="key" />
                    {mail === "password" ? t("Šaljem…") : t("Pošalji link za novu lozinku")}
                  </button>
                </div>
              </div>
            )}
            <div className={kit.panelBlock}>
              <div className={kit.stack}>
                {expectedAccountId && active && (
                  <ProfileVerification
                    kind="person"
                    id={card.id}
                    actorId={expectedAccountId}
                    request={request}
                    disabled={disabled}
                    canGrant={card.emailVerified && card.approval === "approved"}
                    onAccessDenied={clearPrivate}
                    className="button button-block"
                  />
                )}
                {card.role === "member" &&
                  expectedAccountId &&
                  active &&
                  card.approval === "approved" && (
                    <AccountPackage
                      id={card.id}
                      actorId={expectedAccountId}
                      request={request}
                      disabled={disabled}
                      onAccessDenied={clearPrivate}
                      className="button button-block"
                    />
                  )}
                {card.role === "member" && (
                  <Link
                    className="button button-block"
                    href={accountWarningsPath(card.id)}
                    prefetch={false}
                  >
                    <Icon name="warning" />
                    {t("Opomene ovog naloga")}
                  </Link>
                )}
              </div>
            </div>
            <p className={kit.keysHint}>
              {t("Esc zatvara, a strelice lijevo i desno prelaze na prethodnu i sljedeću.")}
            </p>
          </div>
        )}
      </SidePanel>
    </section>
  );
}
