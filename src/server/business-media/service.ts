import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type {
  BusinessMediaAsset,
  BusinessMediaManifest,
  BusinessMediaReceipt,
  BusinessMediaSummary,
  PublicBusinessMediaManifest,
} from "../../lib/business-media";
import {
  galleryInOrder,
  galleryOrderAfterArranging,
  galleryOrderWithNew,
  namesGallery,
  readGalleryOrder,
} from "../../lib/gallery-order";
import {
  AccountAccessError,
  type AccountService,
  type AuthService,
  type CurrentAuthUser,
  getAccountService,
  getAuthService,
} from "../auth";
import { getAuthDatabasePool } from "../auth/service";
import { normalizeBusinessImage } from "./normalize";
import { editableImages, galleryRank } from "./proposals";
import { BusinessMediaAccessError, fail, kindSlot, object, uuid, version } from "./validation";

type Query = Pick<PoolClient, "query">;
type SignedSession = { id: string; userId: string; token: string; expectedAccountId?: string };
type Business = {
  id: string;
  owner_user_id: string;
  status: "draft" | "pending" | "published" | "archived";
  version: number;
  pending_media: boolean;
  /** The owner's order of the gallery's places (migration 0093); see lib/gallery-order. */
  gallery_order: number[];
};
type Image = { bytes: Buffer; mime: "image/webp"; width: number; height: number; version: number };
type ReceiptRow = BusinessMediaReceipt & { fingerprint: string };
const columns = `image.kind,image.slot,image.version,image.width,image.height`;
const eligibleOwner = `u.approval='approved' AND u."emailVerified"=true AND u.role IN ('member','owner')`;
export const businessMediaProjection = `(SELECT jsonb_build_object('logo',(jsonb_agg(asset.value ORDER BY asset.slot) FILTER (WHERE asset.kind='logo'))->0,'cover',(jsonb_agg(asset.value ORDER BY asset.slot) FILTER (WHERE asset.kind='cover'))->0,'gallery',COALESCE(jsonb_agg(asset.value ORDER BY ${galleryRank("b.gallery_order", "asset.slot")}) FILTER (WHERE asset.kind='gallery'),'[]'::jsonb)) FROM (SELECT image.kind,image.slot,jsonb_build_object('kind',image.kind,'slot',image.slot,'version',image.version,'width',image.width,'height',image.height) AS value FROM directory_business_image image WHERE image.business_id=b.id) asset)`;

function eligible(user: CurrentAuthUser | undefined): asserts user is CurrentAuthUser {
  if (!user) fail(401, "AUTHENTICATION_REQUIRED");
  if (user.approval === "suspended") fail(403, "ACCOUNT_SUSPENDED");
  if (user.approval !== "approved") fail(403, "ACCOUNT_PENDING_APPROVAL");
  if (!user.emailVerified) fail(403, "EMAIL_NOT_VERIFIED");
  if (user.role !== "member" && user.role !== "owner") fail(403, "ACCOUNT_ACCESS_DENIED");
}
async function safe<T>(body: () => Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (error) {
    if (error instanceof BusinessMediaAccessError) throw error;
    if (error instanceof AccountAccessError)
      throw new BusinessMediaAccessError(error.status, error.code);
    throw new BusinessMediaAccessError(503, "BUSINESS_MEDIA_UNAVAILABLE");
  }
}
async function transaction<T>(pool: Pool, body: (client: PoolClient) => Promise<T>): Promise<T> {
  return safe(async () => {
    const client = await pool.connect();
    let begun = false,
      discard = false;
    try {
      await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      begun = true;
      await client.query("SET LOCAL lock_timeout='1s'");
      await client.query("SET LOCAL statement_timeout='2s'");
      const result = await body(client);
      await client.query("COMMIT");
      begun = false;
      return result;
    } catch (error) {
      if (begun) {
        try {
          await client.query("ROLLBACK");
        } catch {
          discard = true;
        }
      }
      throw error;
    } finally {
      client.release(discard);
    }
  });
}
async function context(client: PoolClient, session: SignedSession, businessId: string) {
  const hint = (
    await client.query<{ owner_user_id: string }>(
      "SELECT owner_user_id FROM directory_business WHERE id=$1 AND deleted_at IS NULL",
      [businessId],
    )
  ).rows[0];
  if (!hint) fail(404, "BUSINESS_NOT_FOUND");
  const ids = [...new Set([session.userId, hint.owner_user_id])].sort();
  const users = (
    await client.query<CurrentAuthUser>(
      'SELECT id,name,email,"emailVerified",role,approval FROM auth_user WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',
      [ids],
    )
  ).rows;
  const actor = users.find((row) => row.id === session.userId);
  eligible(actor);
  if (session.expectedAccountId !== undefined && actor.id !== session.expectedAccountId)
    fail(401, "ACCOUNT_IDENTITY_CHANGED");
  const signed = await client.query(
    'WITH locked_session AS MATERIALIZED (SELECT id,"expiresAt" FROM auth_session WHERE id=$1 AND "userId"=$2 AND token=$3 FOR UPDATE) SELECT id FROM locked_session WHERE "expiresAt">clock_timestamp()',
    [session.id, session.userId, session.token],
  );
  if (signed.rowCount !== 1) fail(401, "AUTHENTICATION_REQUIRED");
  const business = (
    await client.query<Business>(
      `SELECT b.id,b.owner_user_id,b.status,b.version,b.gallery_order,
              EXISTS(SELECT 1 FROM directory_business_image_proposal p WHERE p.business_id=b.id) AS pending_media
         FROM directory_business b WHERE b.id=$1 AND b.deleted_at IS NULL FOR UPDATE OF b`,
      [businessId],
    )
  ).rows[0];
  if (!business || business.owner_user_id !== hint.owner_user_id) fail(409, "VERSION_CONFLICT");
  if (actor.role !== "owner" && business.owner_user_id !== actor.id)
    fail(404, "BUSINESS_NOT_FOUND");
  return { actor, business };
}
async function manifest(query: Query, business: Business): Promise<BusinessMediaManifest> {
  const images = (
    await query.query<BusinessMediaAsset>(
      `SELECT ${columns} FROM ${editableImages} ORDER BY CASE image.kind WHEN 'logo' THEN 0 WHEN 'cover' THEN 1 ELSE 2 END,${galleryRank("$2::integer[]", "image.slot")}`,
      [business.id, business.gallery_order],
    )
  ).rows;
  const approved =
    business.pending_media && business.status === "published"
      ? (
          await query.query<{ media: BusinessMediaSummary }>(
            `SELECT ${businessMediaProjection} AS media FROM directory_business b WHERE b.id=$1`,
            [business.id],
          )
        ).rows[0]?.media
      : undefined;
  return {
    businessId: business.id,
    businessVersion: business.version,
    status: business.status,
    ...(business.pending_media ? { pendingMedia: true } : {}),
    ...(approved ? { approvedMedia: approved } : {}),
    logo: images.find((row) => row.kind === "logo") ?? null,
    cover: images.find((row) => row.kind === "cover") ?? null,
    gallery: images.filter((row) => row.kind === "gallery"),
  };
}
/**
 * The gallery places that hold a photo: those the owner sees, and those that are public. They
 * differ only while a member's change to a published business waits for review.
 */
async function galleryPlacesOf(query: Query, id: string) {
  const rows = (
    await query.query<{ slot: number; shown: boolean; live: boolean }>(
      `SELECT place.slot,bool_or(place.shown) AS shown,bool_or(place.live) AS live FROM (
         SELECT image.slot,true AS shown,false AS live FROM ${editableImages} WHERE image.kind='gallery'
         UNION ALL
         SELECT i.slot,false,true FROM directory_business_image i WHERE i.business_id=$1 AND i.kind='gallery'
       ) place GROUP BY place.slot ORDER BY place.slot`,
      [id],
    )
  ).rows;
  return {
    shown: rows.filter((row) => row.shown).map((row) => row.slot),
    live: rows.filter((row) => row.live).map((row) => row.slot),
  };
}
async function clearSlot(client: PoolClient, id: string, kind: string, slot: number) {
  await client.query(
    "DELETE FROM directory_business_image_proposal WHERE business_id=$1 AND kind=$2 AND slot=$3",
    [id, kind, slot],
  );
}
async function receipt(
  query: Query,
  actorId: string,
  requestId: string,
  fingerprint: string,
): Promise<BusinessMediaReceipt | null> {
  const row = (
    await query.query<ReceiptRow>(
      'SELECT fingerprint,business_id AS "businessId",result_business_version AS "businessVersion",result_status AS status,kind,slot,result_media_version AS "mediaVersion" FROM directory_business_media_command WHERE actor_user_id=$1 AND request_id=$2',
      [actorId, requestId],
    )
  ).rows[0];
  if (!row) return null;
  if (row.fingerprint !== fingerprint) fail(409, "IDEMPOTENCY_CONFLICT");
  const { fingerprint: _private, ...result } = row;
  return result;
}
function editable(business: Business, wanted: number) {
  if (business.version !== wanted) fail(409, "VERSION_CONFLICT");
  if (business.status === "archived") fail(409, "BUSINESS_ARCHIVED");
  if (business.version >= 2147483647) fail(409, "VERSION_EXHAUSTED");
}
async function record(
  client: PoolClient,
  actor: CurrentAuthUser,
  before: Business,
  operation: "put" | "delete",
  kind: "logo" | "cover" | "gallery",
  slot: number,
  previousMediaVersion: number | null,
  requestId: string,
  fingerprint: string,
  inputHash: string | null,
): Promise<BusinessMediaReceipt> {
  const status = before.status;
  if (status === "archived") fail(409, "BUSINESS_ARCHIVED");
  const saved = (
    await client.query<{ version: number }>(
      "UPDATE directory_business SET version=version+1,status=$2,updated_at=now(),published_at=CASE WHEN $2='published' THEN published_at ELSE NULL END WHERE id=$1 AND version=$3 RETURNING version",
      [before.id, status, before.version],
    )
  ).rows[0];
  if (!saved) fail(409, "VERSION_CONFLICT");
  const mediaVersion = operation === "put" ? saved.version : null;
  await client.query(
    "INSERT INTO directory_business_media_command(actor_user_id,request_id,fingerprint,input_sha256,operation,business_id,kind,slot,result_business_version,result_status,result_media_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    [
      actor.id,
      requestId,
      fingerprint,
      inputHash,
      operation,
      before.id,
      kind,
      slot,
      saved.version,
      status,
      mediaVersion,
    ],
  );
  await client.query(
    "INSERT INTO directory_business_media_event(id,business_id,actor_user_id,operation,kind,slot,previous_business_version,next_business_version,previous_media_version,next_media_version,previous_status,next_status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
    [
      randomUUID(),
      before.id,
      actor.id,
      operation,
      kind,
      slot,
      before.version,
      saved.version,
      previousMediaVersion,
      mediaVersion,
      before.status,
      status,
    ],
  );
  return {
    businessId: before.id,
    businessVersion: saved.version,
    status,
    kind,
    slot,
    mediaVersion,
  };
}

export function createBusinessMediaService({
  accounts,
  auth,
  pool,
}: {
  accounts: AccountService;
  auth: AuthService;
  pool: Pool;
}) {
  async function session(headers: Headers): Promise<SignedSession> {
    return safe(async () => {
      const expectedAccountId = headers.get("X-AhiBizz-Account-ID");
      if (expectedAccountId !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(expectedAccountId))
        fail(400, "INVALID_BUSINESS_MEDIA_INPUT");
      const identity = await accounts.read(headers),
        value = await auth.api.getSession({
          headers,
          query: { disableCookieCache: true, disableRefresh: true },
        });
      if (!value?.session || value.session.userId !== identity.id || value.user.id !== identity.id)
        fail(401, "AUTHENTICATION_REQUIRED");
      return {
        id: value.session.id,
        userId: value.session.userId,
        token: value.session.token,
        ...(expectedAccountId === null ? {} : { expectedAccountId }),
      };
    });
  }
  return {
    async readOwn(headers: Headers, inputId: string): Promise<BusinessMediaManifest> {
      const id = uuid(inputId),
        signed = await session(headers);
      return transaction(pool, async (client) =>
        manifest(client, (await context(client, signed, id)).business),
      );
    },
    async readPublic(inputId: string): Promise<PublicBusinessMediaManifest> {
      const id = uuid(inputId);
      return safe(async () => {
        const row = (
          await pool.query<PublicBusinessMediaManifest>(
            `SELECT b.id AS "businessId",${businessMediaProjection} AS media FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id WHERE b.id=$1 AND b.status='published' AND ${eligibleOwner}`,
            [id],
          )
        ).rows[0] as
          | (PublicBusinessMediaManifest & {
              media: Omit<PublicBusinessMediaManifest, "businessId">;
            })
          | undefined;
        if (!row) fail(404, "BUSINESS_NOT_FOUND");
        return {
          businessId: row.businessId,
          logo: row.media.logo,
          cover: row.media.cover,
          gallery: row.media.gallery,
        };
      });
    },
    async readOwnImage(
      headers: Headers,
      inputId: string,
      inputKind: unknown,
      inputSlot: unknown,
      wantedVersion: number,
    ): Promise<Image | null> {
      const id = uuid(inputId),
        { kind, slot } = kindSlot(inputKind, inputSlot),
        wanted = version(wantedVersion, 2147483647),
        signed = await session(headers);
      return transaction(pool, async (client) => {
        await context(client, signed, id);
        return (
          (
            await client.query<Image>(
              `SELECT bytes,mime,width,height,version FROM directory_business_image_proposal
                WHERE business_id=$1 AND kind=$2 AND slot=$3 AND version=$4 AND bytes IS NOT NULL
               UNION ALL
               SELECT bytes,mime,width,height,version FROM directory_business_image
                WHERE business_id=$1 AND kind=$2 AND slot=$3 AND version=$4`,
              [id, kind, slot, wanted],
            )
          ).rows[0] ?? null
        );
      });
    },
    async readPublicImage(
      inputId: string,
      inputKind: unknown,
      inputSlot: unknown,
      wantedVersion: number,
    ): Promise<Image | null> {
      const id = uuid(inputId),
        { kind, slot } = kindSlot(inputKind, inputSlot),
        wanted = version(wantedVersion, 2147483647);
      return safe(
        async () =>
          (
            await pool.query<Image>(
              `SELECT image.bytes,image.mime,image.width,image.height,image.version FROM directory_business_image image JOIN directory_business b ON b.id=image.business_id JOIN auth_user u ON u.id=b.owner_user_id WHERE b.id=$1 AND image.kind=$2 AND image.slot=$3 AND image.version=$4 AND b.status='published' AND ${eligibleOwner}`,
              [id, kind, slot, wanted],
            )
          ).rows[0] ?? null,
      );
    },
    async save(
      headers: Headers,
      inputId: string,
      inputKind: unknown,
      inputSlot: unknown,
      input: unknown,
      key: string,
    ): Promise<BusinessMediaReceipt> {
      const id = uuid(inputId),
        { kind, slot } = kindSlot(inputKind, inputSlot),
        value = object(input, ["expectedVersion", "bytes"]),
        wanted = version(value.expectedVersion),
        requestId = uuid(key);
      if (!(value.bytes instanceof Uint8Array) || value.bytes.byteLength === 0)
        fail(400, "MEDIA_INVALID");
      if (value.bytes.byteLength > 4 * 1024 * 1024) fail(413, "MEDIA_TOO_LARGE");
      const bytes = Buffer.from(value.bytes),
        inputHash = createHash("sha256").update(bytes).digest("hex"),
        fingerprint = createHash("sha256")
          .update(JSON.stringify({ operation: "put", id, kind, slot, wanted, inputHash }))
          .digest("hex"),
        signed = await session(headers);
      const replay = await transaction(pool, async (client) => {
        const { actor, business } = await context(client, signed, id),
          prior = await receipt(client, actor.id, requestId, fingerprint);
        if (prior) return prior;
        editable(business, wanted);
        return null;
      });
      if (replay) return replay;
      const image = await normalizeBusinessImage(bytes, kind);
      return transaction(pool, async (client) => {
        const { actor, business } = await context(client, signed, id),
          prior = await receipt(client, actor.id, requestId, fingerprint);
        if (prior) return prior;
        editable(business, wanted);
        const previous =
          (
            await client.query<{ version: number }>(
              `SELECT version FROM ${editableImages} WHERE kind=$2 AND slot=$3`,
              [id, kind, slot],
            )
          ).rows[0]?.version ?? null;
        const saved = await record(
          client,
          actor,
          business,
          "put",
          kind,
          slot,
          previous,
          requestId,
          fingerprint,
          inputHash,
        );
        if (kind === "gallery" && previous === null) {
          // A photo at a place that held none goes to the end of the gallery.
          const places = await galleryPlacesOf(client, id);
          await client.query(
            "UPDATE directory_business SET gallery_order=$2::integer[] WHERE id=$1",
            [
              id,
              galleryOrderWithNew(business.gallery_order, [...places.shown, ...places.live], slot),
            ],
          );
        }
        const stage = actor.role === "member" && business.status === "published";
        const table = stage ? "directory_business_image_proposal" : "directory_business_image";
        if (!stage && business.pending_media) await clearSlot(client, id, kind, slot);
        await client.query(
          `INSERT INTO ${table}(business_id,kind,slot,bytes,mime,width,height,version) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(business_id,kind,slot) DO UPDATE SET bytes=EXCLUDED.bytes,mime=EXCLUDED.mime,width=EXCLUDED.width,height=EXCLUDED.height,version=EXCLUDED.version,updated_at=now()`,
          [
            id,
            kind,
            slot,
            image.bytes,
            image.mime,
            image.width,
            image.height,
            saved.businessVersion,
          ],
        );
        return saved;
      });
    },
    async remove(
      headers: Headers,
      inputId: string,
      inputKind: unknown,
      inputSlot: unknown,
      input: unknown,
      key: string,
    ): Promise<BusinessMediaReceipt> {
      const id = uuid(inputId),
        { kind, slot } = kindSlot(inputKind, inputSlot),
        value = object(input, ["expectedVersion"]),
        wanted = version(value.expectedVersion),
        requestId = uuid(key),
        fingerprint = createHash("sha256")
          .update(JSON.stringify({ operation: "delete", id, kind, slot, wanted }))
          .digest("hex"),
        signed = await session(headers);
      return transaction(pool, async (client) => {
        const { actor, business } = await context(client, signed, id),
          prior = await receipt(client, actor.id, requestId, fingerprint);
        if (prior) return prior;
        editable(business, wanted);
        const previous = (
          await client.query<{ version: number }>(
            `SELECT version FROM ${editableImages} WHERE kind=$2 AND slot=$3`,
            [id, kind, slot],
          )
        ).rows[0]?.version;
        if (previous === undefined) fail(404, "MEDIA_NOT_FOUND");
        const saved = await record(
          client,
          actor,
          business,
          "delete",
          kind,
          slot,
          previous,
          requestId,
          fingerprint,
          null,
        );
        await clearSlot(client, id, kind, slot);
        if (actor.role === "member" && business.status === "published") {
          // Removing an unapproved addition cancels it; an approved photo stays live until review.
          await client.query(
            `INSERT INTO directory_business_image_proposal(business_id,kind,slot,version)
             SELECT business_id,kind,slot,$4 FROM directory_business_image
              WHERE business_id=$1 AND kind=$2 AND slot=$3`,
            [id, kind, slot, saved.businessVersion],
          );
        } else {
          await client.query(
            "DELETE FROM directory_business_image WHERE business_id=$1 AND kind=$2 AND slot=$3",
            [id, kind, slot],
          );
        }
        // A place that holds no photo any more leaves the order, so the next photo put there
        // starts at the end. An approved photo whose removal waits for review keeps its place.
        if (kind === "gallery")
          await client.query(
            `UPDATE directory_business SET gallery_order=array_remove(gallery_order,$2::integer)
              WHERE id=$1 AND $2::integer=ANY(gallery_order) AND NOT EXISTS (
                SELECT 1 FROM directory_business_image i
                 WHERE i.business_id=$1 AND i.kind='gallery' AND i.slot=$2::integer)`,
            [id, slot],
          );
        return saved;
      });
    },
    /**
     * The owner's order of the gallery: the list must name exactly the photos the owner sees.
     * It moves no photo from its place (rooms and cars keep pointing at the same pictures) and
     * adds nothing to review: the public gallery shows its approved photos in the new order at
     * once. The business version rises, so a second window with the older order is refused.
     */
    async reorder(
      headers: Headers,
      inputId: string,
      input: unknown,
    ): Promise<BusinessMediaManifest> {
      const id = uuid(inputId),
        value = object(input, ["expectedVersion", "order"]),
        wanted = version(value.expectedVersion),
        order = readGalleryOrder(value.order);
      if (!order?.length) fail(400, "INVALID_BUSINESS_MEDIA_INPUT");
      const signed = await session(headers);
      return transaction(pool, async (client) => {
        const { business } = await context(client, signed, id);
        editable(business, wanted);
        const places = await galleryPlacesOf(client, id);
        if (!namesGallery(order, places.shown)) fail(409, "GALLERY_ORDER_MISMATCH");
        // Asking for the order the gallery already has changes nothing.
        if (galleryInOrder(business.gallery_order, places.shown).join() === order.join())
          return manifest(client, business);
        const next = galleryOrderAfterArranging(business.gallery_order, order, places.live);
        const saved = (
          await client.query<{ version: number }>(
            "UPDATE directory_business SET gallery_order=$2::integer[],version=version+1,updated_at=now() WHERE id=$1 AND version=$3 RETURNING version",
            [id, next, business.version],
          )
        ).rows[0];
        if (!saved) fail(409, "VERSION_CONFLICT");
        return manifest(client, { ...business, version: saved.version, gallery_order: next });
      });
    },
  };
}
export type BusinessMediaService = ReturnType<typeof createBusinessMediaService>;
let service: BusinessMediaService | undefined;
export function getBusinessMediaService(): BusinessMediaService | null {
  if (service) return service;
  const accounts = getAccountService(),
    auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!accounts || !auth || !pool) return null;
  service = createBusinessMediaService({ accounts, auth, pool });
  return service;
}
