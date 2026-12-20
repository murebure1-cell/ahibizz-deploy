import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import {
  OFFER_PRICE_UNITS,
  type OfferItem,
  type OfferItemInput,
  offerDescriptionMin,
  offerItemLimits,
} from "../lib/offer-items";
import { readUnitAllowance } from "./account-package";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import type { AuthService } from "./auth/service";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Query = {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};
const columns = `id,kind,name,description,photo_slots::int[] AS "photoSlots",price_minor AS "priceMinor",
  price_unit AS "priceUnit",applies_to::text[] AS "appliesTo",enabled,quantity,version`;

function invalid(): never {
  throw new AccountAccessError(400, "INVALID_OFFER_ITEM");
}
function text(v: unknown, min: number, max: number): string {
  if (typeof v !== "string") invalid();
  const s = v.trim();
  const control = [...s].some((c) => {
    const code = c.charCodeAt(0);
    return (code < 32 && code !== 10) || code === 127;
  });
  if (s.length < min || s.length > max || control) invalid();
  return s;
}
function integer(v: unknown, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) invalid();
  return v;
}
function distinct<T>(v: unknown, max: number, item: (x: unknown) => T): T[] {
  if (!Array.isArray(v) || v.length > max) invalid();
  const list = v.map(item);
  if (new Set(list).size !== list.length) invalid();
  return list;
}

export function offerItemInput(input: unknown): OfferItemInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const a = input as Record<string, unknown>;
  const keys = [
    "id",
    "expectedVersion",
    "kind",
    "name",
    "description",
    "photoSlots",
    "priceMinor",
    "priceUnit",
    "appliesTo",
    "enabled",
    "quantity",
  ];
  if (Object.keys(a).some((key) => !keys.includes(key))) invalid();
  if (a.kind !== "product" && a.kind !== "addon") invalid();
  if (typeof a.enabled !== "boolean") invalid();
  if (
    typeof a.priceUnit !== "string" ||
    !(OFFER_PRICE_UNITS as readonly string[]).includes(a.priceUnit)
  )
    invalid();
  const expectedVersion = integer(a.expectedVersion, 0, 2147483646);
  if (a.id !== undefined && (typeof a.id !== "string" || !uuid.test(a.id))) invalid();
  if (expectedVersion > 0 && a.id === undefined) invalid();
  const appliesTo =
    a.appliesTo === undefined
      ? []
      : distinct(a.appliesTo, 200, (x) => {
          if (typeof x !== "string" || !uuid.test(x)) invalid();
          return x.toLowerCase();
        });
  if (a.kind === "product" && appliesTo.length) invalid();
  // "50 ml": a product's only. Absent keeps what is stored, null clears it.
  if (a.kind === "addon" && a.quantity !== undefined && a.quantity !== null) invalid();
  const quantity =
    a.quantity === undefined || a.quantity === null
      ? a.quantity
      : text(a.quantity, 1, 40).replace(/\s+/g, " ");
  return {
    ...(a.id === undefined ? {} : { id: (a.id as string).toLowerCase() }),
    expectedVersion,
    kind: a.kind,
    name: text(a.name, 1, 100),
    description: text(a.description, offerDescriptionMin, 1000),
    photoSlots:
      a.photoSlots === undefined ? [] : distinct(a.photoSlots, 8, (x) => integer(x, 1, 8)),
    priceMinor: integer(a.priceMinor, 0, 10000000),
    priceUnit: a.priceUnit as OfferItem["priceUnit"],
    appliesTo,
    enabled: a.enabled,
    ...(quantity === undefined ? {} : { quantity }),
  };
}

function itemDto(row: Record<string, unknown>): OfferItem {
  return row as OfferItem;
}

/** Enabled products and add-ons of a published business of an approved owner. */
export async function readPublicOffer(database: Query, businessId: string) {
  if (!uuid.test(businessId)) return { products: [], addons: [] };
  const { rows } = await database.query(
    `SELECT ${columns} FROM business_offer_item WHERE business_id=$1 AND enabled AND EXISTS (
       SELECT 1 FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id
       WHERE b.id=$1 AND b.deleted_at IS NULL AND b.status='published'
         AND u.approval='approved' AND u."emailVerified")
     ORDER BY created_at,id`,
    [businessId],
  );
  const items = rows.map(itemDto);
  return {
    products: items.filter((i) => i.kind === "product"),
    addons: items.filter((i) => i.kind === "addon"),
  };
}

async function ownBusiness(client: Query, businessId: string, userId: string, lock: boolean) {
  if (!uuid.test(businessId)) throw new AccountAccessError(404, "BUSINESS_NOT_FOUND");
  const { rows } = await client.query(
    `SELECT title,owner_user_id AS "ownerId" FROM directory_business WHERE id=$1 AND owner_user_id=$2
     AND deleted_at IS NULL AND status<>'archived' ${lock ? "FOR UPDATE" : ""}`,
    [businessId, userId],
  );
  if (!rows[0]) throw new AccountAccessError(404, "BUSINESS_NOT_FOUND");
  return { title: String(rows[0].title), ownerId: String(rows[0].ownerId) };
}

async function itemLimit(client: Query, ownerId: string): Promise<number> {
  const allowance = await readUnitAllowance(client as never, ownerId);
  if (allowance.limit === 0) return 0; // a lapsed Basic membership adds nothing new
  return allowance.package === null ? offerItemLimits.business : offerItemLimits[allowance.package];
}

async function session(auth: AuthService, headers: Headers) {
  const access = createAccountAccess(auth);
  return { access, signed: await access.session(headers) };
}

/** The owner's products and add-ons, with the limit of the owner's membership. */
export async function readOwnOffer(
  auth: AuthService,
  pool: Pool,
  headers: Headers,
  businessId: string,
) {
  const { access, signed } = await session(auth, headers);
  return accountTransaction(pool, async (client) => {
    const user = await access.authority(client, signed, false, "read");
    const business = await ownBusiness(client, businessId, user.id, false);
    const { rows } = await client.query(
      `SELECT ${columns} FROM business_offer_item WHERE business_id=$1 ORDER BY created_at,id`,
      [businessId],
    );
    const allowance = await readUnitAllowance(client as never, business.ownerId);
    const limit = await itemLimit(client, business.ownerId);
    return {
      business: { title: business.title },
      items: rows.map(itemDto),
      limit,
      // "2 od 10 · Startup članarina": the founder and the administration hold no membership.
      package: allowance.package,
      products: rows.length,
      productLimit: limit,
    };
  });
}

/** Adds or changes one item; `expectedVersion` 0 adds. */
export async function saveOwnOfferItem(
  auth: AuthService,
  pool: Pool,
  headers: Headers,
  businessId: string,
  input: unknown,
): Promise<OfferItem> {
  const data = offerItemInput(input);
  const { access, signed } = await session(auth, headers);
  return accountTransaction(pool, async (client) => {
    const user = await access.authority(client, signed, false, "write");
    const business = await ownBusiness(client, businessId, user.id, true);
    const id = data.id ?? randomUUID();
    const old = (
      await client.query(
        `SELECT ${columns} FROM business_offer_item WHERE id=$1 AND business_id=$2 FOR UPDATE`,
        [id, businessId],
      )
    ).rows[0] as OfferItem | undefined;
    if ((old?.version ?? 0) !== data.expectedVersion) fail(409, "VERSION_CONFLICT");
    if (old && old.kind !== data.kind) invalid();
    if (data.photoSlots.length) {
      const { rows } = await client.query(
        `SELECT count(*)::int AS n FROM directory_business_image
         WHERE business_id=$1 AND kind='gallery' AND slot=ANY($2::int[])`,
        [businessId, data.photoSlots],
      );
      if (rows[0]?.n !== data.photoSlots.length) fail(400, "INVALID_OFFER_PHOTO");
    }
    if (data.appliesTo.length) {
      const { rows } = await client.query(
        `SELECT count(*)::int AS n FROM (
           SELECT id FROM rental_vehicle WHERE business_id=$1 AND archived_at IS NULL
           UNION ALL SELECT id FROM stay_unit WHERE business_id=$1 AND archived_at IS NULL
           UNION ALL SELECT id FROM booking_service WHERE business_id=$1 AND active
         ) unit WHERE unit.id=ANY($2::uuid[])`,
        [businessId, data.appliesTo],
      );
      if (rows[0]?.n !== data.appliesTo.length) fail(400, "INVALID_OFFER_TARGET");
    }
    const values = [
      id,
      businessId,
      data.name,
      data.description,
      data.photoSlots,
      data.priceMinor,
      data.priceUnit,
      data.appliesTo,
      data.enabled,
      // Not sent: an older client changes an item without losing what the app wrote.
      data.quantity === undefined ? (old?.quantity ?? null) : data.quantity,
    ];
    if (old) {
      const { rows } = await client.query(
        `UPDATE business_offer_item SET name=$3,description=$4,photo_slots=$5,price_minor=$6,
         price_unit=$7,applies_to=$8,enabled=$9,quantity=$10,version=version+1
         WHERE id=$1 AND business_id=$2 RETURNING ${columns}`,
        values,
      );
      return itemDto(rows[0] ?? fail(503, "OFFER_UNAVAILABLE"));
    }
    const count = (
      await client.query(
        "SELECT count(*)::int AS n FROM business_offer_item WHERE business_id=$1",
        [businessId],
      )
    ).rows[0]?.n as number;
    const limit = await itemLimit(client, business.ownerId);
    if (limit === 0) fail(409, "MEMBERSHIP_LAPSED");
    if (count >= limit) fail(409, "OFFER_LIMIT");
    const { rows } = await client.query(
      `INSERT INTO business_offer_item
       (id,business_id,name,description,photo_slots,price_minor,price_unit,applies_to,enabled,quantity,kind)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${columns}`,
      [...values, data.kind],
    );
    return itemDto(rows[0] ?? fail(503, "OFFER_UNAVAILABLE"));
  });
}

/** Removes one item for good; requests that already name it keep their own copy. */
export async function deleteOwnOfferItem(
  auth: AuthService,
  pool: Pool,
  headers: Headers,
  businessId: string,
  itemId: string,
  input: unknown,
) {
  const expected = (input as { expectedVersion?: unknown } | null)?.expectedVersion;
  if (!uuid.test(itemId) || Object.keys(input ?? {}).join() !== "expectedVersion") invalid();
  const version = integer(expected, 1, 2147483647);
  const { access, signed } = await session(auth, headers);
  return accountTransaction(pool, async (client) => {
    const user = await access.authority(client, signed, false, "write");
    await ownBusiness(client, businessId, user.id, true);
    const { rows } = await client.query(
      "DELETE FROM business_offer_item WHERE id=$1 AND business_id=$2 AND version=$3 RETURNING id",
      [itemId, businessId, version],
    );
    if (!rows[0]) fail(409, "VERSION_CONFLICT");
    return { deleted: true as const };
  });
}

function fail(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}
