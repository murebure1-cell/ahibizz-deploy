"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { readMemberPage } from "../../lib/admin-members";
import { memberCardPath } from "../../lib/admin-navigation";
import { counted, kmText, plainDate } from "../../lib/admin-overview";
import { adminActorRequest, errorMessage, responseData } from "../../lib/admin-responses";
import {
  type AdminAid,
  type AidPlan,
  addMonths,
  aidAmount,
  aidInstalments,
  aidLimits,
  daysBetween,
  readAdminAids,
  sortedAids,
} from "../../lib/association-aid";
import { packageMonthlyPrice } from "../../lib/packages";
import { PanelFigures, PanelGroup, PanelItem, panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { AdminHead, AdminState } from "./AdminScreen";
import { requestKey, useAdminResource } from "./admin-data";
import styles from "./numbers.module.css";

const km = (minor: number) => kmText(minor / 100);
const days = (count: number) => counted(count, ["dan", "dana", "dana"]);
const people = (count: number) => counted(count, ["član", "člana", "članova"]);
type Row = { aid: AdminAid; plan: AidPlan };

/**
 * "Pomoć udruženja" (drawing of 2026-12-31): who received what, what came back and who is late,
 * beside how the membership stands. Books only: nothing here sends or takes money.
 */
export function AssociationAid({ accountId }: { accountId: string }) {
  const aids = useAdminResource(accountId, "/api/admin/pomoc", "aid", readAdminAids);
  const [adding, setAdding] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const today = aids.data?.today ?? "";
  const rows = aids.data ? sortedAids(aids.data.rows, today) : null;
  const open = rows?.find(({ aid }) => aid.id === opened) ?? null;
  const late = rows?.filter(({ plan }) => plan.late) ?? [];
  const members = (list: readonly Row[]) =>
    people(new Set(list.map(({ aid }) => aid.userId ?? aid.id)).size);
  const sum = (list: readonly Row[], of: (row: Row) => number) =>
    km(list.reduce((total, row) => total + of(row), 0));
  function saved(words: string) {
    setAdding(false);
    setOpened(null);
    setDone(words);
    aids.reload();
  }
  return (
    <>
      <AdminHead>
        <button
          type="button"
          className={panel.main}
          aria-haspopup="dialog"
          disabled={!rows}
          onClick={() => {
            setDone("");
            setAdding(true);
          }}
        >
          Upiši novu pomoć
        </button>
      </AdminHead>
      {rows && (
        <PanelFigures
          label="Pomoć udruženja"
          figures={[
            {
              id: "dato",
              label: "Dato",
              value: sum(rows, ({ aid }) => aid.amountMinor),
              note: members(rows),
            },
            { id: "vraceno", label: "Vraćeno", value: sum(rows, ({ plan }) => plan.paidMinor) },
            { id: "duguju", label: "Još duguju", value: sum(rows, ({ plan }) => plan.leftMinor) },
            {
              id: "kasni",
              label: "Kasni",
              value: sum(late, ({ plan }) => plan.late?.amountMinor ?? 0),
              note: members(late),
            },
          ]}
        />
      )}
      {done && (
        <p className={panel.done} role="status">
          {done}
        </p>
      )}
      <AdminState of={aids} rows={3} />
      {rows && (
        <div className={panel.scroll} aria-busy={aids.loading}>
          {rows.length > 0 ? (
            <table className={panel.table}>
              <thead>
                <tr>
                  <th scope="col">Član</th>
                  <th scope="col" data-wide="">
                    Članarina
                  </th>
                  <th scope="col" data-wide="" className={styles.sum}>
                    Primio
                  </th>
                  <th scope="col" data-wide="" className={styles.sum}>
                    Vratio
                  </th>
                  <th scope="col" data-wide="" className={styles.sum}>
                    Još duguje
                  </th>
                  <th scope="col" data-wide="">
                    Sljedeća rata
                  </th>
                  <th scope="col">
                    <span className={panel.srOnly}>Radnja</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <Line
                    key={row.aid.id}
                    row={row}
                    today={today}
                    open={() => {
                      setDone("");
                      setOpened(row.aid.id);
                    }}
                  />
                ))}
              </tbody>
            </table>
          ) : (
            <p className={panel.empty}>Još nije upisana nijedna pomoć.</p>
          )}
        </div>
      )}
      <Sheet open={adding} onClose={() => setAdding(false)} title="Nova pomoć" closeLabel="Zatvori">
        {adding && (
          <NewAid
            accountId={accountId}
            today={today}
            cancel={() => setAdding(false)}
            saved={() => saved("Pomoć je upisana.")}
          />
        )}
      </Sheet>
      <Sheet
        open={open !== null}
        onClose={() => setOpened(null)}
        title={open?.plan.leftMinor ? "Uplata rate" : "Uplate"}
        closeLabel="Zatvori"
      >
        {open && (
          <Payments
            key={open.aid.id}
            accountId={accountId}
            row={open}
            today={today}
            cancel={() => setOpened(null)}
            saved={saved}
          />
        )}
      </Sheet>
    </>
  );
}

function Membership({ aid, today }: { aid: AdminAid; today: string }) {
  const { billing } = aid;
  const lapsed = billing.standing === "lapsed";
  const since = lapsed ? billing.freeUntil : billing.paymentProblem ? billing.paidThrough : null;
  if (since)
    return (
      <span className={panel.two}>
        <span className={panel.tone} data-tone="danger">
          Kasni {days(Math.max(0, daysBetween(since.slice(0, 10), today)))}
        </span>
        <span>
          {lapsed ? `${packageMonthlyPrice("basic")} KM mjesečno` : "Naplata nije uspjela"}
        </span>
      </span>
    );
  const until = billing.standing === "paid" ? billing.paidThrough : billing.freeUntil;
  if (until && (billing.standing === "paid" || billing.standing === "free"))
    return (
      <span className={panel.two}>
        <span>{billing.standing === "paid" ? "Plaćeno do" : "Besplatno do"}</span>
        <span>{plainDate(until)}</span>
      </span>
    );
  return billing.standing === "manual" ? "Ručno dodijeljena" : "–";
}

function Next({ plan }: { plan: AidPlan }) {
  if (plan.late)
    return (
      <span className={panel.two}>
        <span className={panel.tone} data-tone="danger">
          Kasni {days(plan.late.days)}
        </span>
        <span>
          {km(plan.late.amountMinor)}, {plainDate(plan.late.since)}
        </span>
      </span>
    );
  if (!plan.next) return "Sve vraćeno";
  return (
    <span className={panel.two}>
      <span>{plainDate(plan.next.due)}</span>
      <span>{km(plan.next.amountMinor - plan.next.paidMinor)}</span>
    </span>
  );
}

function Line({ row: { aid, plan }, today, open }: { row: Row; today: string; open: () => void }) {
  return (
    <tr>
      <td>
        <span className={panel.two}>
          {aid.userId ? (
            <Link href={memberCardPath(aid.userId)} prefetch={false} className={panel.inline}>
              {aid.name}
            </Link>
          ) : (
            <span>{aid.name}, obrisan nalog</span>
          )}
          <span>{plainDate(aid.givenOn)}</span>
        </span>
        {/* A phone has no room for the columns that say it. */}
        <span className={panel.narrow}>
          <span className={styles.under}>
            Vratio {km(plan.paidMinor)} od {km(aid.amountMinor)}
          </span>
          <span className={styles.under}>
            {plan.next && !plan.late && "Sljedeća rata"}
            <Next plan={plan} />
          </span>
        </span>
      </td>
      <td data-wide="">
        <Membership aid={aid} today={today} />
      </td>
      <td data-wide="" className={styles.sum}>
        {km(aid.amountMinor)}
      </td>
      <td data-wide="" className={styles.sum}>
        {km(plan.paidMinor)}
      </td>
      <td data-wide="" className={styles.sum}>
        {km(plan.leftMinor)}
      </td>
      <td data-wide="">
        <Next plan={plan} />
      </td>
      <td>
        <div className={panel.acts}>
          <button
            type="button"
            className={`${panel.quiet} ${panel.small}`}
            aria-haspopup="dialog"
            onClick={open}
          >
            {plan.leftMinor ? "Upiši uplatu" : "Uplate"}
            <span className={panel.srOnly}>: {aid.name}</span>
          </button>
        </div>
      </td>
    </tr>
  );
}

/** Sends one entry; `error` is what stopped it. */
function useEntry(accountId: string, path: string) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function send(method: "POST" | "DELETE", body: unknown, then: () => void) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await responseData(
        await adminActorRequest(accountId)(path, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      then();
    } catch (failure) {
      setError(errorMessage(failure));
      setSaving(false);
    }
  }
  return { saving, error, send };
}

function Actions({
  save,
  saving,
  ready,
  cancel,
}: {
  save: string;
  saving: boolean;
  ready: boolean;
  cancel: () => void;
}) {
  return (
    <div className={styles.pair}>
      <button type="button" className={panel.quiet} onClick={cancel}>
        Odustani
      </button>
      <button type="submit" className={panel.main} disabled={saving || !ready}>
        {saving ? "Čuvam…" : save}
      </button>
    </div>
  );
}

function NewAid({
  accountId,
  today,
  cancel,
  saved,
}: {
  accountId: string;
  today: string;
  cancel: () => void;
  saved: () => void;
}) {
  // One id for one entry: sent again after a lost answer, it is written once.
  const [id] = useState(requestKey);
  const [member, setMember] = useState<{ id: string; name: string } | null>(null);
  const [amount, setAmount] = useState("");
  const [givenOn, setGivenOn] = useState(today);
  const [count, setCount] = useState("12");
  // Null while it follows the day the help was given.
  const [first, setFirst] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const { saving, error, send } = useEntry(accountId, "/api/admin/pomoc");
  const amountMinor = aidAmount(amount);
  const instalments = /^\d{1,3}$/.test(count) ? Number(count) : 0;
  const firstDue = first ?? (givenOn && addMonths(givenOn, 1));
  const plan =
    amountMinor &&
    amountMinor >= 100 &&
    instalments > 0 &&
    instalments <= aidLimits.instalments &&
    firstDue
      ? aidInstalments({ amountMinor, instalments, firstDue })
      : null;
  const [one, last] = [plan?.[0], plan?.at(-1)];
  const ready = Boolean(member && plan && givenOn && givenOn <= today && firstDue >= givenOn);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || !member) return;
    void send(
      "POST",
      { id, member: member.id, amountMinor, givenOn, instalments, firstDue, note: note.trim() },
      saved,
    );
  }
  return (
    <form className={panel.fields} onSubmit={submit}>
      <p className={panel.lead}>Novac se ne šalje kroz AhiBizz. Ovdje se samo vodi evidencija.</p>
      <MemberPicker accountId={accountId} picked={member} onPick={setMember} />
      <div className={styles.pair}>
        <label className={panel.field}>
          <span>Iznos u KM</span>
          <input
            className={panel.input}
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            required
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <label className={panel.field}>
          <span>Datum</span>
          <input
            type="date"
            className={panel.input}
            max={today}
            value={givenOn}
            required
            onChange={(event) => setGivenOn(event.target.value)}
          />
        </label>
        <label className={panel.field}>
          <span>Broj rata</span>
          <input
            className={panel.input}
            inputMode="numeric"
            autoComplete="off"
            value={count}
            required
            onChange={(event) => setCount(event.target.value.trim())}
          />
        </label>
        <label className={panel.field}>
          <span>Prva rata</span>
          <input
            type="date"
            className={panel.input}
            min={givenOn}
            value={firstDue}
            required
            onChange={(event) => setFirst(event.target.value)}
          />
        </label>
      </div>
      <p className={styles.sentence} role="status">
        {one && last
          ? `${counted(instalments, ["rata", "rate", "rata"])} po ${km(one.amountMinor)}, ${instalments > 1 ? "zadnja " : ""}${last.amountMinor === one.amountMinor ? "" : `${km(last.amountMinor)} `}${plainDate(last.due)}`
          : "Upiši iznos i broj rata, do 120."}
      </p>
      <label className={panel.field}>
        <span>Napomena, vidi je samo administracija</span>
        <textarea
          className={panel.input}
          rows={3}
          maxLength={aidLimits.note}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      <Actions save="Sačuvaj" saving={saving} ready={ready} cancel={cancel} />
    </form>
  );
}

/** The member is chosen from the list of accounts, never typed: two people can share a name. */
function MemberPicker({
  accountId,
  picked,
  onPick,
}: {
  accountId: string;
  picked: { id: string; name: string } | null;
  onPick: (member: { id: string; name: string } | null) => void;
}) {
  const [words, setWords] = useState("");
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const typed = setTimeout(() => setAsked(words.trim()), 300);
    return () => clearTimeout(typed);
  }, [words]);
  const found = useAdminResource(
    accountId,
    !picked && asked ? `/api/admin/clanovi?${new URLSearchParams({ trazi: asked })}` : null,
    "members",
    readMemberPage,
  );
  const list = !picked && asked && words.trim() === asked && !found.loading ? found.data : null;
  return (
    <div className={panel.field}>
      <label className={panel.field}>
        <span>Član</span>
        <input
          className={panel.input}
          placeholder="Ime ili email"
          autoComplete="off"
          value={picked?.name ?? words}
          required
          onChange={(event) => {
            onPick(null);
            setWords(event.target.value);
          }}
        />
      </label>
      {found.error && !picked && (
        <p className={panel.error} role="alert">
          {found.error}
        </p>
      )}
      {list &&
        (list.rows.length > 0 ? (
          <div className={styles.facts}>
            <PanelGroup>
              {list.rows.slice(0, 5).map((row) => (
                <PanelItem
                  key={row.id}
                  title={row.name}
                  sub={row.email}
                  chevron={false}
                  onClick={() => onPick({ id: row.id, name: row.name })}
                />
              ))}
            </PanelGroup>
          </div>
        ) : (
          <p className={panel.lead}>Nema člana za „{asked}”.</p>
        ))}
    </div>
  );
}

function Payments({
  accountId,
  row: { aid, plan },
  today,
  cancel,
  saved,
}: {
  accountId: string;
  row: Row;
  today: string;
  cancel: () => void;
  saved: (words: string) => void;
}) {
  const [id] = useState(requestKey);
  const waiting = plan.instalments.find((item) => item.paidMinor < item.amountMinor);
  const [amount, setAmount] = useState(() =>
    waiting ? km(waiting.amountMinor - waiting.paidMinor).replace(" KM", "") : "",
  );
  const [paidOn, setPaidOn] = useState(today);
  // What the next press takes back: a payment's id, or the whole entry.
  const [asking, setAsking] = useState<string | null>(null);
  const { saving, error, send } = useEntry(accountId, `/api/admin/pomoc/${aid.id}`);
  const amountMinor = aidAmount(amount);
  const left = amountMinor === null ? null : plan.leftMinor - amountMinor;
  const ready = left !== null && left >= 0 && paidOn >= aid.givenOn && paidOn <= today;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (ready)
      void send("POST", { id, amountMinor, paidOn }, () => saved("Uplata rate je upisana."));
  }
  const takeBack = (what: string, payment: string | null, words: string) => (
    <button
      type="button"
      className={`${panel.danger} ${panel.small}`}
      disabled={saving}
      onClick={() =>
        asking === what ? void send("DELETE", { payment }, () => saved(words)) : setAsking(what)
      }
    >
      {asking === what ? "Potvrdi" : "Poništi"}
      <span className={panel.srOnly}>: {payment ? "uplata" : "cijeli upis"}</span>
    </button>
  );
  return (
    <div className={panel.fields}>
      <p className={panel.lead}>
        {aid.name}, {plan.leftMinor ? `još duguje ${km(plan.leftMinor)}` : "sve vraćeno"}
      </p>
      {plan.leftMinor > 0 && (
        <form className={panel.fields} onSubmit={submit}>
          <div className={styles.pair}>
            <label className={panel.field}>
              <span>Iznos u KM</span>
              <input
                className={panel.input}
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                required
                onChange={(event) => setAmount(event.target.value)}
              />
            </label>
            <label className={panel.field}>
              <span>Stiglo</span>
              <input
                type="date"
                className={panel.input}
                min={aid.givenOn}
                max={today}
                value={paidOn}
                required
                onChange={(event) => setPaidOn(event.target.value)}
              />
            </label>
          </div>
          <p className={styles.sentence} role="status">
            {left === null
              ? "Upiši iznos."
              : left < 0
                ? `Iznos je veći od duga, ${km(plan.leftMinor)}.`
                : left === 0
                  ? "Poslije ove uplate sve je vraćeno."
                  : `Poslije ove uplate duguje ${km(left)}.`}
          </p>
          <Actions save="Upiši" saving={saving} ready={ready} cancel={cancel} />
        </form>
      )}
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.facts}>
        <PanelGroup title="Već upisano">
          {[...aid.payments].reverse().map((payment) => (
            <PanelItem
              key={payment.id}
              title={km(payment.amountMinor)}
              sub={`stiglo ${plainDate(payment.paidOn)}`}
              end={takeBack(payment.id, payment.id, "Uplata je poništena.")}
            />
          ))}
          <PanelItem
            title={`Pomoć ${km(aid.amountMinor)}`}
            sub={`${plainDate(aid.givenOn)}, ${counted(aid.instalments, ["rata", "rate", "rata"])}`}
            end={takeBack("aid", null, "Upis pomoći je poništen.")}
          />
        </PanelGroup>
      </div>
      {aid.note && (
        <p className={panel.lead}>
          Napomena: <span className={styles.note}>{aid.note}</span>
        </p>
      )}
    </div>
  );
}
