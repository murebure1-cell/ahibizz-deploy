import type { PoolClient } from "pg";
import { heldReasons } from "../../lib/admin-billing";
import { counted, csv, groupDigits, kmText } from "../../lib/admin-overview";
import {
  type PaymentFilter,
  type PaymentPage,
  type PaymentRow,
  type PaymentState,
  type PaymentView,
  paymentStates,
  paymentsPerPage,
} from "../../lib/admin-payments";
import { creditPack, isCreditPackId } from "../../lib/credits";
import { accountDate, homeDayLine } from "../../lib/display-date";
import { isPackageId, type PackageId, packageName } from "../../lib/packages";
import { type SponsoredKind, sponsoredNames } from "../../lib/sponsored";
import { chargedText, type HeldPayment, heldPayment, pricedAs, refundedKm } from "../billing/admin";
import { type BillingMode, billingMode } from "../billing/config";
import { chargedKm } from "../billing/invoices";
import { foldedSearch, privateSearchWords } from "../directory/read-service";

type Query = Pick<PoolClient, "query">;

/**
 * Everything billing wrote down, one row each: an event held for a look (a resolved one stays,
 * with its note), a payment of a membership, an entry of Ahi credits, and a pack whose card was
 * refused. $1 the billing mode, $2 one member or null, $3 the words: a member or a business of
 * theirs.
 */
const payments = `
  WITH event AS (
    SELECT 'held' AS source, i.id::text AS id, i.user_id, i.received_at AS at,
           CASE WHEN i.resolved_at IS NULL THEN 'held' ELSE 'resolved' END AS state,
           strpos(i.body,'"ahibizz_credit_order_id"')>0 OR EXISTS (
             SELECT 1 FROM credit_order o WHERE o.user_id=i.user_id AND o.mode=i.mode
                AND strpos(i.body,o.dodo_payment_id)>0) AS credits
      FROM billing_webhook_inbox i WHERE i.mode=$1 AND i.status='held'
    UNION ALL
    SELECT 'membership', id::text, user_id, COALESCE(paid_at,created_at),
           CASE WHEN status='failed' THEN 'failed' WHEN refunded_minor>0 THEN 'refunded' ELSE 'paid' END, false
      FROM billing_payment WHERE mode=$1 AND status IN ('succeeded','failed') AND gross_minor>0
    UNION ALL
    SELECT 'credits', id::text, user_id, created_at,
           CASE WHEN kind IN ('refund','spend_reversal') THEN 'refunded' WHEN kind='admin' THEN 'manual'
                ELSE 'paid' END, true
      FROM credit_ledger WHERE mode=$1
    UNION ALL
    SELECT 'pack', id::text, user_id, updated_at, 'failed', true
      FROM credit_order WHERE mode=$1 AND status='failed'
  ), payment AS (
    SELECT e.*, u.name, u.email FROM event e
      LEFT JOIN auth_user u ON u.id=e.user_id AND u.erased_at IS NULL
     WHERE ($2::text IS NULL OR e.user_id=$2) AND (cardinality($3::text[])=0 OR e.user_id IN (
       SELECT m.id FROM auth_user m
         LEFT JOIN directory_business b ON b.owner_user_id=m.id AND b.deleted_at IS NULL
        WHERE m.erased_at IS NULL GROUP BY m.id
       HAVING ${foldedSearch("concat_ws(' ',m.name,m.email,string_agg(b.title,' '))")} ILIKE ALL ($3::text[])))
  )`;

const filters: Record<PaymentFilter, string> = {
  sve: "true",
  provjera: "state='held'",
  clanarine: "NOT credits",
  krediti: "credits",
  vraceno: "state='refunded'",
};

type Stored = {
  source: "held" | "membership" | "credits" | "pack";
  id: string;
  at: Date;
  state: PaymentState;
  userId: string | null;
  name: string | null;
  email: string | null;
  event: string | null;
  outcome: string | null;
  body: string | null;
  note: string | null;
  package: string | null;
  gross: number | null;
  currency: string | null;
  refunded: number | null;
  kind: "purchase" | "refund" | "spend" | "spend_reversal" | "admin" | null;
  delta: number | null;
  pack: string | null;
  place: SponsoredKind | null;
  days: number | null;
  business: string | null;
};
/** What waits for a look first, then the newest. */
async function select(
  client: Query,
  mode: BillingMode,
  { show, q, member }: PaymentView,
  limit: number | null,
  offset = 0,
) {
  return (
    await client.query<Stored>(
      `${payments}
       SELECT t.source, t.id, t.at, t.state, t.user_id AS "userId", t.name, t.email,
              i.event_type AS event, i.outcome, i.body, i.resolution_note AS note,
              COALESCE(p.package,mo.package,ms.package) AS package, p.gross_minor AS gross, p.currency,
              p.refunded_minor AS refunded, l.kind, l.delta, co.pack,
              pl.kind AS place, pl.duration_days AS days, b.title AS business
         FROM (SELECT * FROM payment WHERE ${filters[show]}
                ORDER BY state='held' DESC, at DESC, source, id LIMIT $4 OFFSET $5) t
         LEFT JOIN billing_webhook_inbox i ON i.id=CASE WHEN t.source='held' THEN t.id::bigint END
         LEFT JOIN billing_payment p ON p.id=CASE WHEN t.source='membership' THEN t.id::uuid END
         LEFT JOIN billing_order mo ON mo.id=p.order_id
         LEFT JOIN billing_subscription ms ON ms.id=p.subscription_id
         LEFT JOIN credit_ledger l ON l.id=CASE WHEN t.source='credits' THEN t.id::bigint END
         LEFT JOIN credit_order co ON co.id=CASE WHEN t.source='pack' THEN t.id::uuid ELSE l.order_id END
         LEFT JOIN promotion_order pl ON pl.id=l.promotion_order_id
         LEFT JOIN directory_business b ON b.id=pl.business_id
        ORDER BY t.state='held' DESC, t.at DESC, t.source, t.id`,
      [mode, member, privateSearchWords(q), limit, offset],
    )
  ).rows;
}

type Ordered = { item: string | null; amount: number };
/** What our own orders and payments behind the held events were for, by the ids they name. */
async function readOrdered(client: Query, mode: BillingMode, held: HeldPayment[]) {
  if (!held.length) return () => undefined;
  const { rows } = await client.query<Ordered & { key: string }>(
    `SELECT id::text AS key, package AS item, amount_minor AS amount
       FROM billing_order WHERE id=ANY($2::uuid[])
     UNION ALL SELECT id::text, pack, amount_minor FROM credit_order WHERE id=ANY($2::uuid[])
     UNION ALL SELECT dodo_payment_id, pack, amount_minor
       FROM credit_order WHERE mode=$1 AND dodo_payment_id=ANY($3::text[])
     UNION ALL SELECT p.dodo_payment_id, COALESCE(p.package,o.package), p.gross_minor
       FROM billing_payment p LEFT JOIN billing_order o ON o.id=p.order_id
      WHERE p.mode=$1 AND p.dodo_payment_id=ANY($3::text[])`,
    [
      mode,
      held.flatMap(({ creditOrderId, orderId }) => creditOrderId ?? orderId ?? []),
      held.flatMap(({ paymentId }) => paymentId ?? []),
    ],
  );
  const known = new Map(rows.map((row) => [row.key, row]));
  return (one: HeldPayment): Ordered | undefined =>
    [one.creditOrderId, one.orderId, one.paymentId].flatMap(
      (key) => (key && known.get(key)) || [],
    )[0];
}

const came = (event: string) =>
  event.startsWith("payment.")
    ? "Uplata"
    : event.startsWith("refund.")
      ? "Povrat novca"
      : event.startsWith("dispute.")
        ? "Osporena uplata"
        : event.startsWith("subscription.")
          ? "Izmjena pretplate"
          : event;
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const packName = (credits: number) => `${groupDigits(credits)} Ahi kredita`;
/** "Startup za decembar": a membership is paid for a month, on the day it was charged. */
const membershipName = (id: PackageId, at: Date) =>
  `${packageName(id)} za ${homeDayLine(at, "bs").split(" ").at(-1)}`;
/** The name of what was ordered in the row, and with its price where the payment is looked at. */
function bought({ item, amount }: Ordered, at: Date): { what: string; priced: string } | null {
  if (isCreditPackId(item)) {
    const { credits, price } = creditPack(item);
    return { what: packName(credits), priced: `${packName(credits)}, ${kmText(price, true)}` };
  }
  if (!isPackageId(item)) return null;
  return {
    what: membershipName(item, at),
    priced: `${packageName(item)}, ${kmText(chargedKm(item, amount), true)}`,
  };
}
const creditsText = (delta: number) =>
  `${delta < 0 ? "−" : "+"}${counted(Math.abs(delta), ["kredit", "kredita", "kredita"])}`;

/** A row in words, and its amounts as numbers for the file. */
type Told = PaymentRow & {
  email: string | null;
  km: number | null;
  credits: number | null;
  returned: number | null;
};
function tell(row: Stored, ordered: Awaited<ReturnType<typeof readOrdered>>): Told {
  const said = (
    what: string,
    amount: string,
    more: Partial<Pick<Told, "detail" | "km" | "credits" | "returned" | "reason" | "held">>,
  ): Told => ({
    id: `${row.source}-${row.id}`,
    at: row.at.toISOString(),
    member: row.userId ? { id: row.name && row.userId, name: row.name ?? "Obrisan nalog" } : null,
    email: row.email,
    state: row.state,
    what,
    amount,
    detail: null,
    reason: null,
    held: null,
    km: null,
    credits: null,
    returned: null,
    ...more,
  });
  const pack = isCreditPackId(row.pack) ? creditPack(row.pack) : null;
  const ofPackage = isPackageId(row.package) ? row.package : null;

  if (row.source === "held") {
    const event = heldPayment(row.body ?? "");
    const order = ordered(event);
    const thing = order ? bought(order, row.at) : null;
    const arrived = came(row.event ?? "");
    const km = pricedAs(event)?.km ?? null;
    return said(
      thing?.what ?? arrived,
      km === null ? chargedText(event) : kmText(km, true),
      row.state === "held"
        ? {
            km,
            reason: capital(heldReasons[row.outcome ?? ""] ?? row.outcome ?? ""),
            held: { inboxId: row.id, came: arrived, ordered: thing?.priced ?? null },
          }
        : { km, reason: row.note },
    );
  }
  if (row.source === "membership") {
    const gross = row.gross ?? 0;
    const km = ofPackage && row.currency === "EUR" ? chargedKm(ofPackage, gross) : null;
    const returned = km && row.refunded ? refundedKm(km, gross, row.refunded) : null;
    return said(
      ofPackage ? membershipName(ofPackage, row.at) : "Članarina",
      km === null ? chargedText({ amountMinor: gross, currency: row.currency }) : kmText(km, true),
      {
        km,
        returned,
        // The whole of it needs no words beside the state.
        detail:
          returned !== null && (row.refunded ?? 0) < gross
            ? `Vraćeno ${kmText(returned, true)}`
            : null,
      },
    );
  }
  if (row.source === "pack")
    return said(
      pack ? packName(pack.credits) : "Ahi krediti",
      pack ? kmText(pack.price, true) : "",
      {
        km: pack?.price ?? null,
      },
    );
  const credits = row.delta ?? 0;
  if (row.kind === "purchase")
    return said(packName(credits), pack ? kmText(pack.price, true) : "", {
      km: pack?.price ?? null,
      credits,
    });
  if (row.kind === "refund")
    return said(packName(pack?.credits ?? -credits), creditsText(credits), {
      credits,
      returned: pack && refundedKm(pack.price, pack.credits, -credits),
      detail: "Povrat uplate",
    });
  if (row.kind === "admin") return said("Ručna izmjena kredita", creditsText(credits), { credits });
  return said(
    `${row.place ? sponsoredNames[row.place] : "Plaćeno mjesto"}${row.days ? `, ${row.days} dana` : ""}`,
    creditsText(credits),
    { credits, detail: row.business },
  );
}

async function readTold(client: Query, mode: BillingMode, view: PaymentView, whole = false) {
  const rows = whole
    ? await select(client, mode, view, null)
    : await select(client, mode, view, paymentsPerPage, (view.page - 1) * paymentsPerPage);
  const held = rows.flatMap((row) => (row.source === "held" ? heldPayment(row.body ?? "") : []));
  const ordered = await readOrdered(client, mode, held);
  return rows.map((row) => tell(row, ordered));
}

export async function readPayments(client: Query, view: PaymentView): Promise<PaymentPage> {
  const mode = billingMode();
  if (!mode)
    return {
      rows: [],
      counts: { sve: 0, provjera: 0, clanarine: 0, krediti: 0, vraceno: 0 },
      member: null,
    };
  const told = await readTold(client, mode, view);
  const { rows: counts } = await client.query<PaymentPage["counts"]>(
    `${payments} SELECT ${Object.entries(filters)
      .map(([id, where]) => `(count(*) FILTER (WHERE ${where}))::int AS "${id}"`)
      .join(", ")} FROM payment`,
    [mode, view.member, privateSearchWords(view.q)],
  );
  if (!counts[0]) throw new Error("payments_unavailable");
  const { rows: member } = await client.query<{ id: string; name: string }>(
    "SELECT id, name FROM auth_user WHERE id=$1 AND erased_at IS NULL",
    [view.member],
  );
  return {
    rows: told.map(({ email: _, km: _km, credits: _credits, returned: _returned, ...row }) => row),
    counts: counts[0],
    member: member[0] ?? null,
  };
}

/** The same list as a table, whole: the filter and the search hold, the page does not. */
export async function paymentsCsv(client: Query, view: PaymentView): Promise<string> {
  const mode = billingMode();
  const rows = mode ? await readTold(client, mode, view, true) : [];
  return csv([
    [
      "datum",
      "clan",
      "email",
      "sta",
      "detalj",
      "iznos",
      "iznos_km",
      "krediti",
      "vraceno_km",
      "stanje",
      "razlog",
    ],
    ...rows.map((row) => [
      accountDate(row.at),
      row.member?.name ?? null,
      row.email,
      row.what,
      row.detail,
      row.amount,
      row.km,
      row.credits,
      row.returned,
      paymentStates[row.state],
      row.reason,
    ]),
  ]);
}
