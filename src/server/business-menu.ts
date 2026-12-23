import type { Pool } from "pg";
import {
  type BusinessMenu,
  isPdf,
  type MeatSource,
  type MenuFile,
  menuLimits,
  readBusinessMenu,
} from "../lib/business-menu";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { countAttempt } from "./auth/attempt-limit";
import { type AuthService, getAuthDatabasePool } from "./auth/service";
import { publicBusinessWhere } from "./directory/public-rule";
import { normalizeRasterImage, RasterImageError } from "./media/normalize-image";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Query = {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

function rowMenu(row: Record<string, unknown> | undefined): BusinessMenu {
  if (!row) return { items: [], meat: [], version: 0 };
  try {
    return {
      ...readBusinessMenu({ items: row.items, meat: row.meat }),
      version: Number(row.version),
    };
  } catch {
    return { items: [], meat: [], version: Number(row.version) || 0 };
  }
}

/** What was uploaded as the menu's file: pictures by page, or the one PDF; null with nothing. */
async function menuFile(database: Query, businessId: string): Promise<MenuFile> {
  const { rows } = await database.query(
    "SELECT page::int AS page, version::int AS version, mime FROM business_menu_file WHERE business_id=$1 ORDER BY page",
    [businessId],
  );
  if (!rows.length) return null;
  return {
    kind: rows[0]?.mime === "application/pdf" ? "pdf" : "images",
    pages: rows.map((row) => ({ page: Number(row.page), version: Number(row.version) })),
  };
}

/**
 * Adds what only a read knows: `confirmed` on every meat statement and the uploaded file.
 * `confirmed` is true only while a confirmed partnership (0113) stands in which this business
 * buys from the named, public supplier. It says who supplies; it is never a Halal certificate.
 */
async function complete(
  database: Query,
  businessId: string,
  menu: BusinessMenu,
): Promise<BusinessMenu> {
  const sources = [...menu.meat, ...menu.items.flatMap((item) => (item.meat ? [item.meat] : []))];
  const named = [...new Set(sources.flatMap((row) => row.supplierBusinessId ?? []))];
  const confirmed = new Set(
    named.length
      ? (
          await database.query(
            `SELECT p.supplier_business_id AS id FROM business_partnership p
             JOIN directory_business b ON b.id=p.supplier_business_id
             JOIN auth_user u ON u.id=b.owner_user_id
             WHERE p.buyer_business_id=$1 AND p.supplier_business_id=ANY($2::uuid[])
               AND p.status='confirmed' AND ${publicBusinessWhere}`,
            [businessId, named],
          )
        ).rows.map((row) => String(row.id))
      : [],
  );
  const read = (row: MeatSource): MeatSource => ({
    kind: row.kind,
    supplier: row.supplier,
    supplierBusinessId: row.supplierBusinessId ?? null,
    confirmed: !!row.supplierBusinessId && confirmed.has(row.supplierBusinessId),
  });
  return {
    items: menu.items.map((item) => (item.meat ? { ...item, meat: read(item.meat) } : item)),
    meat: menu.meat.map(read),
    file: await menuFile(database, businessId),
    version: menu.version,
  };
}

/** The menu of a published business of an approved owner; empty when there is none. */
export async function readPublicMenu(database: Query, businessId: string): Promise<BusinessMenu> {
  if (!uuid.test(businessId)) return { items: [], meat: [], file: null, version: 0 };
  const { rows } = await database.query(
    `SELECT m.items, m.meat, m.version FROM directory_business b
     JOIN auth_user u ON u.id=b.owner_user_id LEFT JOIN business_menu m ON m.business_id=b.id
     WHERE b.id=$1 AND ${publicBusinessWhere}`,
    [businessId],
  );
  if (!rows[0]) return { items: [], meat: [], file: null, version: 0 };
  return complete(database, businessId, rowMenu(rows[0].version === null ? undefined : rows[0]));
}

/** The menu of a business for its own page; null when it cannot be read. */
export async function businessPageMenu(businessId: string): Promise<BusinessMenu | null> {
  const pool = getAuthDatabasePool();
  return pool ? readPublicMenu(pool, businessId).catch(() => null) : null;
}

type Actor = { id: string; role: string };
/** The business whose menu this account may edit: its own, or any for the administration. */
async function ownBusiness(
  client: Query,
  businessId: string,
  user: Actor,
  lock: boolean,
): Promise<{ title: string }> {
  if (!uuid.test(businessId)) throw new AccountAccessError(404, "BUSINESS_NOT_FOUND");
  const { rows } = await client.query(
    `SELECT title FROM directory_business WHERE id=$1 AND (owner_user_id=$2 OR $3)
     AND deleted_at IS NULL AND status<>'archived' ${lock ? "FOR UPDATE" : ""}`,
    [businessId, user.id, user.role === "owner"],
  );
  if (!rows[0]) throw new AccountAccessError(404, "BUSINESS_NOT_FOUND");
  return { title: String(rows[0].title) };
}
/** The administration's change of somebody else's menu is written down (0136). */
async function auditMenu(client: Query, businessId: string, user: Actor, what: string) {
  await client.query(
    `INSERT INTO directory_moderation_audit (id,actor_user_id,business_id,action,previous_status,
       next_status,previous_version,next_version,reason)
     SELECT gen_random_uuid(),$2,id,'side-update',status,status,version,version,$3
       FROM directory_business WHERE id=$1 AND owner_user_id<>$2`,
    [businessId, user.id, what],
  );
}

/** The owner's own view of the menu, for editing. */
export async function readOwnMenu(
  auth: AuthService,
  pool: Pool,
  headers: Headers,
  businessId: string,
) {
  const access = createAccountAccess(auth);
  const session = await access.session(headers);
  return accountTransaction(pool, async (client) => {
    const user = await access.authority(client, session, false, "read");
    const business = await ownBusiness(client, businessId, user, false);
    const { rows } = await client.query(
      "SELECT items, meat, version FROM business_menu WHERE business_id=$1",
      [businessId],
    );
    return { business, menu: await complete(client, businessId, rowMenu(rows[0])) };
  });
}

/** Replaces the menu; `expectedVersion` guards against a second open editor. */
export async function saveOwnMenu(
  auth: AuthService,
  pool: Pool,
  headers: Headers,
  businessId: string,
  input: unknown,
) {
  const value = input as { expectedVersion?: unknown } | null;
  let menu: ReturnType<typeof readBusinessMenu>;
  try {
    menu = readBusinessMenu(input);
  } catch {
    throw new AccountAccessError(400, "INVALID_MENU");
  }
  if (!Number.isSafeInteger(value?.expectedVersion) || (value?.expectedVersion as number) < 0)
    throw new AccountAccessError(400, "INVALID_MENU");
  const access = createAccountAccess(auth);
  const session = await access.session(headers);
  return accountTransaction(pool, async (client) => {
    const user = await access.authority(client, session, false, "write");
    await ownBusiness(client, businessId, user, true);
    const current = (
      await client.query("SELECT version FROM business_menu WHERE business_id=$1 FOR UPDATE", [
        businessId,
      ])
    ).rows[0] as { version: number } | undefined;
    if ((current?.version ?? 0) !== value?.expectedVersion)
      throw new AccountAccessError(409, "VERSION_CONFLICT");
    // A dish's picture is one of the business's own gallery pictures, as a product's is.
    const slots = [...new Set(menu.items.flatMap((item) => item.photoSlot ?? []))];
    if (slots.length) {
      const found = await client.query(
        `SELECT count(*)::int AS n FROM directory_business_image
         WHERE business_id=$1 AND kind='gallery' AND slot=ANY($2::int[])`,
        [businessId, slots],
      );
      if (found.rows[0]?.n !== slots.length)
        throw new AccountAccessError(400, "INVALID_MENU_PHOTO");
    }
    const { rows } = await client.query(
      `INSERT INTO business_menu (business_id, items, meat, version, updated_by, updated_at)
       VALUES ($1, $2::jsonb, $3::jsonb, 1, $4, clock_timestamp())
       ON CONFLICT (business_id) DO UPDATE SET items=EXCLUDED.items, meat=EXCLUDED.meat,
         version=business_menu.version+1, updated_by=EXCLUDED.updated_by, updated_at=clock_timestamp()
       RETURNING items, meat, version`,
      [businessId, JSON.stringify(menu.items), JSON.stringify(menu.meat), user.id],
    );
    await auditMenu(client, businessId, user, "Izmijenjen jelovnik");
    return complete(client, businessId, rowMenu(rows[0]));
  });
}

const menuPage = { width: 1600, height: 1200, fit: "inside", withoutEnlargement: true } as const;
/** Uploads an hour for one account: a menu has at most eight pages. */
export const menuFileRule = { windowSeconds: 3600, max: 60 };

/** `?page=`: absent is `fallback`, else a whole number from 1 to 8. */
export function menuFilePage<T>(value: string | null, fallback: T): number | T {
  if (value === null) return fallback;
  if (!/^[1-8]$/.test(value)) throw new AccountAccessError(400, "INVALID_MENU_FILE");
  return Number(value);
}

/**
 * D5: one picture of the menu at `page`, or the one PDF. A picture is normalised to WebP like
 * every upload; a PDF is kept as sent and only ever offered as a download. Uploading one kind
 * removes the other.
 */
export async function putOwnMenuFile(
  auth: AuthService,
  pool: Pool,
  headers: Headers,
  businessId: string,
  page: number,
  kind: "image" | "pdf",
  bytes: Uint8Array,
): Promise<MenuFile> {
  const access = createAccountAccess(auth);
  const session = await access.session(headers);
  // Whose menu it is, and how often it is sent, come before anything is decoded.
  await accountTransaction(pool, async (client) => {
    const user = await access.authority(client, session, false, "read");
    await ownBusiness(client, businessId, user, false);
    const limit = await countAttempt(client, `menu-file:${user.id}`, menuFileRule);
    if (!limit.allowed) throw new AccountAccessError(429, "TOO_MANY_REQUESTS");
  });
  let stored: Uint8Array;
  if (kind === "pdf") {
    if (page !== 1 || !isPdf(bytes)) throw new AccountAccessError(400, "INVALID_MENU_FILE");
    if (bytes.byteLength > menuLimits.pdfBytes)
      throw new AccountAccessError(413, "MEDIA_TOO_LARGE");
    stored = bytes;
  } else {
    try {
      stored = (await normalizeRasterImage(bytes, menuPage)).bytes;
    } catch (error) {
      if (error instanceof RasterImageError) throw new AccountAccessError(error.status, error.code);
      throw error;
    }
  }
  const mime = kind === "pdf" ? "application/pdf" : "image/webp";
  return accountTransaction(pool, async (client) => {
    const user = await access.authority(client, session, false, "write");
    await ownBusiness(client, businessId, user, true);
    await client.query("DELETE FROM business_menu_file WHERE business_id=$1 AND mime<>$2", [
      businessId,
      mime,
    ]);
    await client.query(
      `INSERT INTO business_menu_file (business_id,page,mime,bytes) VALUES ($1,$2,$3,$4)
       ON CONFLICT (business_id,page) DO UPDATE SET mime=EXCLUDED.mime, bytes=EXCLUDED.bytes,
         version=nextval('business_menu_file_version'), updated_at=clock_timestamp()`,
      [businessId, page, mime, Buffer.from(stored)],
    );
    await auditMenu(client, businessId, user, "Dodana slika ili PDF jelovnika");
    return menuFile(client, businessId);
  });
}

/** D6: removes one page, or everything when no page is named. */
export async function deleteOwnMenuFile(
  auth: AuthService,
  pool: Pool,
  headers: Headers,
  businessId: string,
  page: number | null,
): Promise<MenuFile> {
  const access = createAccountAccess(auth);
  const session = await access.session(headers);
  return accountTransaction(pool, async (client) => {
    const user = await access.authority(client, session, false, "write");
    await ownBusiness(client, businessId, user, true);
    await client.query(
      "DELETE FROM business_menu_file WHERE business_id=$1 AND ($2::int IS NULL OR page=$2)",
      [businessId, page],
    );
    await auditMenu(client, businessId, user, "Uklonjena slika ili PDF jelovnika");
    return menuFile(client, businessId);
  });
}

/**
 * D7: the bytes of one page, for everyone while the business is public; before that only for
 * its owner and the administration (`viewerId` is the signed-in account, or null), so the editor
 * can show a draft's file.
 */
export async function readMenuFilePage(
  database: Query,
  businessId: string,
  page: number,
  viewerId: string | null,
): Promise<{ bytes: Buffer; mime: string; open: boolean; version: string } | null> {
  if (!uuid.test(businessId)) return null;
  const { rows } = await database.query(
    `SELECT f.bytes, f.mime, f.version::text AS version, (${publicBusinessWhere}) AS open FROM business_menu_file f
     JOIN directory_business b ON b.id=f.business_id JOIN auth_user u ON u.id=b.owner_user_id
     WHERE f.business_id=$1 AND f.page=$2 AND b.deleted_at IS NULL
       AND ((${publicBusinessWhere}) OR (b.status<>'archived' AND (b.owner_user_id=$3
         OR EXISTS (SELECT 1 FROM auth_user a WHERE a.id=$3 AND a.role='owner'))))`,
    [businessId, page, viewerId],
  );
  const row = rows[0];
  return row
    ? {
        bytes: row.bytes as Buffer,
        mime: String(row.mime),
        open: row.open === true,
        version: String(row.version),
      }
    : null;
}

/** A picture is WebP. A PDF is whatever its owner sent: only ever a download, never sniffed. */
export function menuFileResponse(
  found: { bytes: Buffer; mime: string; open: boolean; version: string },
  v: string | null,
): Response {
  // A version names one file: another number is not this file, and is never cached as it.
  if (v !== null && v !== found.version)
    return Response.json(
      { code: "NOT_FOUND" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  const pdf = found.mime === "application/pdf";
  return new Response(new Uint8Array(found.bytes), {
    headers: {
      "Content-Type": pdf ? "application/pdf" : "image/webp",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": pdf ? 'attachment; filename="jelovnik.pdf"' : "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      // A version names one file for good (the sequence of 0121); a draft's is never shared.
      "Cache-Control": found.open && v !== null ? "public, max-age=86400" : "private, no-store",
    },
  });
}
