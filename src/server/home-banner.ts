import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { cache } from "react";
import {
  type HomeBannerAdmin,
  type HomeBannerInput,
  type HomeBannerView,
  homeBannerId,
  homeBannerImageMaxBytes,
} from "../lib/home-banner";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "./auth/service";
import { getDatabase } from "./db";
import { publicBusinessWhere } from "./directory/read-service";
import { normalizeRasterImage } from "./media/normalize-image";

/**
 * The home's sponsored banner (migration 0074): set by the administration alone, never charged.
 * No price, payment, package or promotion order is read or written here, and nothing is granted.
 */

/** A banner's version: the moment of its last change, in milliseconds. */
const bannerVersionSql =
  "floor(extract(epoch FROM coalesce(updated_at, created_at)) * 1000)::bigint::text";

/**
 * The banner that stands on the home page now: switched on, in its time, and leading somewhere
 * public. With a viewer, a banner for a business whose owner the viewer blocked is passed over,
 * as the home rows and the search pass it over (`$1` is the viewer).
 */
function liveHomeBannerQuery(blockViewer: boolean) {
  return `SELECT h.id, h.title, h.subtitle, h.cta_label AS "ctaLabel", h.url,
    h.business_id AS "businessId", b.title AS "businessName", b.city AS "businessCity",
    i.width, i.height,
    floor(extract(epoch FROM coalesce(h.updated_at, h.created_at)) * 1000)::bigint::text AS version
  FROM home_banner h
  LEFT JOIN directory_business b ON b.id = h.business_id
  LEFT JOIN auth_user u ON u.id = b.owner_user_id
  LEFT JOIN home_banner_image i ON i.banner_id = h.id
  WHERE h.active AND h.starts_at <= now() AND (h.ends_at IS NULL OR h.ends_at > now())
    AND (h.business_id IS NULL OR (${publicBusinessWhere}))${
      blockViewer
        ? `
    AND (h.business_id IS NULL OR NOT EXISTS (SELECT 1 FROM people_block pb
      WHERE pb.actor_id = $1 AND pb.target_id = b.owner_user_id AND pb.blocked))`
        : ""
    }
  ORDER BY h.position, h.starts_at, h.id
  LIMIT 1`;
}
export const liveHomeBannerSql = liveHomeBannerQuery(false);

type LiveRow = {
  id: string;
  title: string;
  subtitle: string | null;
  ctaLabel: string;
  url: string | null;
  businessId: string | null;
  businessName: string | null;
  businessCity: string | null;
  width: number | null;
  height: number | null;
  version: string;
};

export function homeBannerImagePath(id: string, version: string | number) {
  return `/api/home-banner/${id}/image?v=${version}`;
}

export function homeBannerView(row: LiveRow): HomeBannerView {
  const href = row.businessId ? `/djelatnosti/${row.businessId}` : (row.url ?? "/");
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    ctaLabel: row.ctaLabel,
    href,
    external: href.startsWith("https://"),
    businessName: row.businessId ? row.businessName : null,
    businessCity: row.businessId ? row.businessCity : null,
    image:
      row.width && row.height
        ? {
            src: homeBannerImagePath(row.id, row.version),
            width: row.width,
            height: row.height,
          }
        : null,
  };
}

const adminColumns = `h.id, h.business_id AS "businessId", b.title AS "businessTitle", h.url,
  h.title, h.subtitle, h.cta_label AS "ctaLabel", h.starts_at AS "startsAt", h.ends_at AS "endsAt",
  h.active, h.position, i.width, i.height,
  floor(extract(epoch FROM coalesce(h.updated_at, h.created_at)) * 1000)::bigint::text AS version,
  h.created_at AS "createdAt", h.updated_at AS "updatedAt"`;
const adminSource = `home_banner h
  LEFT JOIN directory_business b ON b.id = h.business_id
  LEFT JOIN home_banner_image i ON i.banner_id = h.id`;

type AdminRow = Omit<
  HomeBannerAdmin,
  "image" | "startsAt" | "endsAt" | "createdAt" | "updatedAt"
> & {
  startsAt: Date;
  endsAt: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
  width: number | null;
  height: number | null;
  version: string;
};
function adminShaped(row: AdminRow): HomeBannerAdmin {
  return {
    id: row.id,
    businessId: row.businessId,
    businessTitle: row.businessTitle,
    url: row.url,
    title: row.title,
    subtitle: row.subtitle,
    ctaLabel: row.ctaLabel,
    startsAt: new Date(row.startsAt).toISOString(),
    endsAt: row.endsAt ? new Date(row.endsAt).toISOString() : null,
    active: row.active,
    position: row.position,
    image:
      row.width && row.height
        ? { width: row.width, height: row.height, version: Number(row.version) }
        : null,
    version: row.version,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

/** A new picture for a banner: decoded, cut to at most 1600 × 1200 and stored as WebP. */
export async function bannerImage(bytes: Uint8Array) {
  if (!(bytes instanceof Uint8Array) || !bytes.byteLength)
    throw new AccountAccessError(400, "MEDIA_INVALID");
  if (bytes.byteLength > homeBannerImageMaxBytes)
    throw new AccountAccessError(413, "MEDIA_TOO_LARGE");
  try {
    return await normalizeRasterImage(bytes, {
      width: 1600,
      height: 1200,
      fit: "inside",
      withoutEnlargement: true,
    });
  } catch {
    throw new AccountAccessError(400, "MEDIA_INVALID");
  }
}

export type HomeBannerSave = HomeBannerInput & {
  /** The banner to change; none makes a new one. */
  id?: string | null;
  /** A new picture, as uploaded. */
  image?: Uint8Array | null;
  /** Takes the picture away (a new one wins). */
  dropImage?: boolean;
  /**
   * The banner's version when the form was opened. A banner changed since (switched off in
   * another tab, say) is not overwritten: the save is refused with BANNER_CHANGED.
   */
  expectedVersion?: string | null;
};

export function createHomeBannerStore(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  const target = (id: unknown) => {
    const found = homeBannerId(id);
    if (!found) throw new AccountAccessError(400, "INVALID_REQUEST");
    return found;
  };
  return {
    /** Every banner, the ones that stand first at the top. */
    async list(headers: Headers) {
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true, "read");
        const { rows } = await client.query<AdminRow>(
          `SELECT ${adminColumns} FROM ${adminSource}
           ORDER BY h.active DESC, h.position, h.starts_at DESC, h.id LIMIT 100`,
        );
        return { operatorId: operator.id, banners: rows.map(adminShaped) };
      });
    },

    /** Makes or changes one banner; a business it leads to must exist and not be deleted. */
    async save(headers: Headers, input: HomeBannerSave) {
      const id = input.id ? target(input.id) : null;
      if ((input.businessId === null) === (input.url === null))
        throw new AccountAccessError(400, "INVALID_REQUEST");
      const session = await access.session(headers);
      const picture = input.image?.byteLength ? input.image : null;
      // Decoded for the administration only, and outside a transaction, so no lock waits for it.
      if (picture)
        await accountTransaction(pool, (client) => access.authority(client, session, true, "read"));
      const image = picture && (await bannerImage(picture));
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true);
        if (input.businessId) {
          const business = await client.query(
            "SELECT 1 FROM directory_business WHERE id = $1 AND deleted_at IS NULL",
            [input.businessId],
          );
          if (!business.rowCount) throw new AccountAccessError(404, "BUSINESS_NOT_FOUND");
        }
        const values = [
          input.businessId,
          input.url,
          input.title,
          input.subtitle,
          input.ctaLabel,
          input.startsAt,
          input.endsAt,
          input.active,
          input.position,
          operator.id,
        ];
        let saved: string;
        if (id) {
          const expected = input.expectedVersion ?? null;
          const result = await client.query(
            `UPDATE home_banner SET business_id = $2, url = $3, title = $4, subtitle = $5,
               cta_label = $6, starts_at = $7, ends_at = $8, active = $9, position = $10,
               updated_by = $11, updated_at = now()
             WHERE id = $1 AND ($12::text IS NULL OR ${bannerVersionSql} = $12::text)`,
            [id, ...values, expected],
          );
          if (!result.rowCount) {
            const exists = expected
              ? await client.query("SELECT 1 FROM home_banner WHERE id = $1", [id])
              : null;
            if (exists?.rowCount) throw new AccountAccessError(409, "BANNER_CHANGED");
            throw new AccountAccessError(404, "BANNER_NOT_FOUND");
          }
          saved = id;
        } else {
          saved = randomUUID();
          await client.query(
            `INSERT INTO home_banner (id, business_id, url, title, subtitle, cta_label, starts_at,
               ends_at, active, position, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [saved, ...values],
          );
        }
        if (image)
          await client.query(
            `INSERT INTO home_banner_image (banner_id, mime, bytes, width, height)
             VALUES ($1, 'image/webp', $2, $3, $4)
             ON CONFLICT (banner_id) DO UPDATE
               SET mime = EXCLUDED.mime, bytes = EXCLUDED.bytes,
                   width = EXCLUDED.width, height = EXCLUDED.height`,
            [saved, image.bytes, image.width, image.height],
          );
        else if (input.dropImage)
          await client.query("DELETE FROM home_banner_image WHERE banner_id = $1", [saved]);
        return { id: saved };
      });
    },

    /** Any banner's picture, for the administration's own preview. */
    async image(headers: Headers, id: unknown) {
      const banner = target(id);
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        await access.authority(client, session, true, "read");
        const { rows } = await client.query<{ bytes: Buffer }>(
          "SELECT bytes FROM home_banner_image WHERE banner_id = $1",
          [banner],
        );
        return rows[0] ?? null;
      });
    },

    /** Takes a banner off the home page at once; it stays in the list and can be switched on again. */
    async switchOff(headers: Headers, id: unknown) {
      const banner = target(id);
      const session = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true);
        const result = await client.query(
          `UPDATE home_banner SET active = false, updated_by = $2, updated_at = now()
           WHERE id = $1`,
          [banner, operator.id],
        );
        if (!result.rowCount) throw new AccountAccessError(404, "BANNER_NOT_FOUND");
      });
    },

    /** Deletes a banner and its picture; one that is already gone is not an error. */
    async remove(headers: Headers, id: unknown) {
      const banner = target(id);
      const session = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        await access.authority(client, session, true);
        await client.query("DELETE FROM home_banner WHERE id = $1", [banner]);
      });
    },
  };
}

export type HomeBannerStore = ReturnType<typeof createHomeBannerStore>;

export function getHomeBannerStore(): HomeBannerStore | null {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createHomeBannerStore(auth, pool) : null;
}

/**
 * The banner for the home page, or null: none set, none in its time, or the database away.
 * It is read on every home render, never from a shared cache: a business that leaves public
 * view, a viewer's block and the end of the banner's time all count at once, as they do for
 * its picture (`readHomeBannerImage`). The table holds a handful of rows.
 */
export const readHomeBanner = cache(
  async (blockViewer: string | null = null): Promise<HomeBannerView | null> => {
    try {
      const db = getDatabase();
      if (!db.configured()) return null;
      const { rows } = blockViewer
        ? await db.query(liveHomeBannerQuery(true), [blockViewer])
        : await db.query(liveHomeBannerSql);
      const row = rows[0] as LiveRow | undefined;
      return row ? homeBannerView(row) : null;
    } catch {
      return null;
    }
  },
);

/**
 * The picture of the banner that stands on the home page now; any other banner's picture is
 * the administration's alone (the store's `image`).
 */
export async function readHomeBannerImage(id: unknown): Promise<{ bytes: Buffer } | null> {
  const banner = homeBannerId(id);
  if (!banner) return null;
  const db = getDatabase();
  if (!db.configured()) return null;
  const { rows } = await db.query(
    `SELECT i.bytes FROM (${liveHomeBannerSql}) l
       JOIN home_banner_image i ON i.banner_id = l.id WHERE l.id = $1`,
    [banner],
  );
  return (rows[0] as { bytes: Buffer } | undefined) ?? null;
}
