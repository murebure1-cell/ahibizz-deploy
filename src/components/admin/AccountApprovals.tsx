"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AdminAccountApproval,
  type AdminAccountPage,
  type AdminAccountQuery,
  adminAccountPath,
  adminAccountQuery,
  readAdminAccountDecision,
  readAdminAccountPage,
} from "../../lib/admin-accounts";
import { msg } from "../../lib/i18n/translate";
import { accountWarningsPath } from "../../lib/moderation";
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
const filters: { approval: AdminAccountApproval; label: string }[] = [
  { approval: "pending", label: msg("Čeka odobrenje") },
  { approval: "approved", label: msg("Odobreni") },
  { approval: "suspended", label: msg("Suspendovani") },
];
const initialView = adminAccountQuery("pending", 1);

type Props = {
  request?: AdminAccountRequest;
  expectedAccountId?: string;
  embedded?: boolean;
  readyOnly?: boolean;
  active?: boolean;
};
export function AccountApprovals(props: Props) {
  return <ApprovalWorkspace key={props.expectedAccountId ?? "unavailable"} {...props} />;
}
function ApprovalWorkspace({
  request = browserAdminRequest,
  expectedAccountId,
  embedded = false,
  readyOnly = false,
  active = true,
}: Props) {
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
        const path = readyOnly ? nextKey.replace("/accounts?", "/accounts/ready?") : nextKey;
        const response = await transport(path, {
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
    [scopedRequest, clearPrivate, readyOnly],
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
        approval === "approved"
          ? target.approval === "suspended"
            ? msg("Nalog je ponovo aktivan.")
            : msg("Nalog je odobren.")
          : target.approval === "pending"
            ? msg("Prijava je odbijena.")
            : msg("Nalog je suspendovan."),
      );
      // The panel goes on to the next account in the list (Airbnb „Sljedeće”).
      setOpenId((open) => {
        if (open !== target.id) return open;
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

  const disabled = pending !== null || loading || needsReview || !!error;
  const accounts = data?.accounts ?? [];
  const openIndex = openId ? accounts.findIndex((item) => item.id === openId) : -1;
  const opened = openIndex >= 0 ? accounts[openIndex] : undefined;
  const [shown, setShown] = useState<SafeAccountProfile | undefined>(opened);
  useEffect(() => {
    if (opened) setShown(opened);
  }, [opened]);
  const card = opened ?? shown;
  // A count is shown once its list is known whole (one page, read in this session).
  const countOf = (approval: AdminAccountApproval) => {
    const page = cache.current.get(adminAccountPath(adminAccountQuery(approval, 1, view.q)));
    return page && !page.hasMore ? page.accounts.length : undefined;
  };
  const stateOf = (account: SafeAccountProfile): [Tone | undefined, string] =>
    account.role === "owner"
      ? [undefined, t("Administracija")]
      : account.approval === "approved"
        ? ["ok", t("Odobren")]
        : account.approval === "suspended"
          ? ["error", t("Odbijen ili suspendovan")]
          : ["wait", t("Čeka odobrenje")];
  const emailChip = (account: SafeAccountProfile) =>
    account.emailVerified ? (
      <Chip tone="ok" icon="check">
        {t("Email potvrđen")}
      </Chip>
    ) : (
      <Chip tone="wait">{t("Email nije potvrđen")}</Chip>
    );
  const saving = (account: SafeAccountProfile, approval: "approved" | "suspended") =>
    pending?.id === account.id && pending.approval === approval;
  function actions(account: SafeAccountProfile, size: "small" | "large") {
    if (account.role === "owner") return null;
    const small = size === "small" ? " button-small" : "";
    const name = account.name;
    return (
      <>
        {account.approval === "pending" && (
          <ConfirmButton
            className={`button${small} ${size === "small" ? "" : kit.dangerOutline}`}
            disabled={disabled}
            title={t("Odbiti nalog {ime}?", { ime: name })}
            description={t(
              "Osoba ne ulazi u aplikaciju i ne može dodati djelatnost. Odluku možeš kasnije promijeniti.",
            )}
            confirmLabel={t("Odbij nalog")}
            onConfirm={() => void decide(account, "suspended")}
          >
            {saving(account, "suspended") ? t("Spremanje…") : t("Odbij")}
          </ConfirmButton>
        )}
        {account.approval === "approved" && (
          <ConfirmButton
            className={`button${small} ${kit.dangerOutline}`}
            disabled={disabled}
            title={t("Suspendovati nalog {ime}?", { ime: name })}
            description={t("Osoba ne ulazi u aplikaciju dok nalog ponovo ne aktiviraš.")}
            confirmLabel={t("Suspenduj nalog")}
            onConfirm={() => void decide(account, "suspended")}
          >
            {saving(account, "suspended")
              ? t("Spremanje…")
              : size === "small"
                ? t("Suspenduj")
                : t("Suspenduj nalog")}
          </ConfirmButton>
        )}
        {account.approval === "pending" && (
          <button
            className={`button button-primary${small}`}
            type="button"
            disabled={disabled || !account.emailVerified}
            title={account.emailVerified ? undefined : t("Email nije potvrđen")}
            onClick={() => void decide(account, "approved")}
          >
            {size === "large" && <Icon name="check" />}
            {saving(account, "approved")
              ? t("Spremanje…")
              : size === "small"
                ? t("Odobri")
                : t("Odobri nalog")}
          </button>
        )}
        {account.approval === "suspended" && (
          <button
            className={`button${small} ${size === "large" ? "button-primary" : ""}`}
            type="button"
            disabled={disabled}
            onClick={() => void decide(account, "approved")}
          >
            {saving(account, "approved") ? t("Spremanje…") : t("Aktiviraj")}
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
  ) : view.approval === "pending" ? (
    <Empty
      title={t("Nijedan nalog ne čeka odobrenje.")}
      text={t("Novi nalozi su aktivni odmah, pa ovdje rijetko nešto stoji.")}
      action={
        readyOnly ? undefined : (
          <button
            type="button"
            className="button button-small"
            onClick={() => changeView(adminAccountQuery("approved", 1))}
          >
            {t("Pogledaj odobrene")}
          </button>
        )
      }
    />
  ) : (
    <Empty icon="user" title={t("Ovdje nema naloga.")} />
  );
  return (
    <section aria-label={embedded ? t("Nalozi") : undefined}>
      {!embedded && <h2 className={kit.sr}>{t("Nalozi")}</h2>}
      <div className={kit.toolbar}>
        {!readyOnly && (
          <Pills
            label={t("Stanje naloga")}
            row
            value={view.approval}
            onChange={(approval) => {
              if (pending === null) changeView(adminAccountQuery(approval, 1, view.q));
            }}
            items={filters.map((item) => ({
              id: item.approval,
              label: t(item.label),
              count: countOf(item.approval),
            }))}
          />
        )}
        <form className={kit.searchForm} onSubmit={searchAccounts}>
          <SearchField
            label={t("Ime ili email")}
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
      {view.approval === "pending" && !readyOnly && (
        <div style={{ marginBottom: "var(--space-5)" }}>
          <Note>
            {t(
              "Novi nalozi su aktivni odmah. Ovdje čekaju samo nalozi otvoreni prije 6. 12. 2026.",
            )}
          </Note>
        </div>
      )}
      {inputError && (
        <Note tone="error" icon="warning" role="alert">
          {t(inputError)}
        </Note>
      )}
      {notice && (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <Note tone="ok" icon="check" role="status">
            {t(notice)}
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
          label={t("Nalozi")}
          busy={loading}
          selected={openId}
          onOpen={setOpenId}
          columns={[
            { label: t("Nalog") },
            { label: t("Email") },
            { label: t("Stanje") },
            { label: t("Radnje"), hidden: true },
          ]}
          rows={accounts.map((account) => {
            const [tone, state] = stateOf(account);
            return {
              key: account.id,
              name: account.name,
              first: (
                <Who name={account.name} sub={account.email} onOpen={() => setOpenId(account.id)} />
              ),
              cells: [
                [emailChip(account), t("Email")],
                [
                  <State key="s" tone={tone}>
                    {state}
                  </State>,
                  t("Stanje"),
                ],
              ],
              actions: actions(account, "small"),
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
                label: t(filter?.label ?? "Nalozi"),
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
        footer={card && card.role !== "owner" ? actions(card, "large") : null}
      >
        {card && (
          <div key={card.id}>
            <div className={kit.who} style={{ gap: 16 }}>
              <Avatar name={card.name} size={64} />
              <div className={kit.whoText}>
                <State tone={stateOf(card)[0]}>{stateOf(card)[1]}</State>
                <h2 style={{ marginTop: 4 }}>
                  <bdi>{card.name}</bdi>
                </h2>
                <p className={kit.panelSub} style={{ marginTop: 0 }}>
                  {card.email}
                </p>
              </div>
            </div>
            <div className={kit.panelBlock}>
              <Facts
                rows={[
                  [t("Email"), emailChip(card)],
                  [t("Stanje"), stateOf(card)[1]],
                ]}
              />
            </div>
            {card.role !== "owner" && card.approval === "pending" && !card.emailVerified && (
              <div className={kit.panelBlock}>
                <Note tone="wait" icon="warning">
                  {t(
                    "Odobriti možeš samo nalog s potvrđenim emailom. Ostali čekaju da korisnik otvori link iz emaila za potvrdu.",
                  )}
                </Note>
              </div>
            )}
            {card.approval === "suspended" && (
              <div className={kit.panelBlock}>
                <Note tone="error" icon="warning">
                  {t("Osoba ne ulazi u aplikaciju dok nalog ponovo ne aktiviraš.")}
                </Note>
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
                {card.role !== "owner" &&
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
                {card.role !== "owner" && (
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
