import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { dateKey } from "../../lib/booking-time";
import {
  type BusinessDetails,
  emptyBusinessDetails,
  readBusinessDetails,
} from "../../lib/business-details";
import { hasTypedAddress, mapPointRefused, restoredStatus } from "../../lib/business-location";
import type { MapPointBusiness, MapPointWrite } from "../../lib/map-points";
import { readBusinessAllowance } from "../account-package";
import { type AuthService, getAuthService } from "../auth";
import { AccountAccessError, type AccountService, getAccountService } from "../auth/accounts";
import { type CurrentAuthUser, getAuthDatabasePool } from "../auth/service";
import {
  applyBusinessImageProposals,
  clearBusinessImageProposals,
} from "../business-media/proposals";
import { queueNotice } from "../notice-mail";
import { businessOwnViews30 } from "../views";
import {
  columnMap,
  columns,
  createPublicDirectoryService,
  dto,
  foldedSearch,
  listDirectory,
  privateSearchable,
  privateSearchWords,
  type Row,
} from "./read-service";
import {
  type BusinessFields,
  type BusinessStatus,
  DirectoryAccessError,
  type DirectoryBusiness,
  type DirectoryCategory,
  fail,
} from "./types";
import {
  businessInput,
  businessKeys,
  completeFields,
  expectedVersion,
  mapPointItems,
  object,
  sisterLedInput,
  text,
  uuid,
  versionInput,
  womenOnlyServiceInput,
} from "./validation";

/** Field values compare by content: the subcategory list is an array (0089). */
function same(left: unknown, right: unknown): boolean {
  return Array.isArray(left) || Array.isArray(right)
    ? JSON.stringify(left ?? []) === JSON.stringify(right ?? [])
    : left === right;
}
function fields(value: DirectoryBusiness): BusinessFields {
  return Object.fromEntries(businessKeys.map((key) => [key, value[key]])) as BusinessFields;
}
function eligible(user: CurrentAuthUser | undefined): asserts user is CurrentAuthUser {
  if (!user) fail(401, "AUTHENTICATION_REQUIRED");
  if (user.approval === "suspended") fail(403, "ACCOUNT_SUSPENDED");
  if (user.approval !== "approved") fail(403, "ACCOUNT_PENDING_APPROVAL");
  if (user.emailVerified !== true) fail(403, "EMAIL_NOT_VERIFIED");
  if (!["member", "owner"].includes(user.role)) fail(403, "ACCOUNT_ACCESS_DENIED");
}
/** A business goes to review or is published only with a point on the map. */
function mapPoint(
  from: BusinessStatus,
  to: BusinessStatus,
  before: BusinessFields,
  next: BusinessFields,
): void {
  if (mapPointRefused({ from, to, before, next })) fail(409, "MAP_POINT_REQUIRED");
}
function owner(user: CurrentAuthUser): void {
  if (user.role !== "owner") fail(403, "OWNER_REQUIRED");
}
async function safe<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof DirectoryAccessError) throw error;
    if (error instanceof AccountAccessError)
      throw new DirectoryAccessError(error.status, error.code);
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      ["23505", "23503"].includes(String(error.code))
    )
      fail(409, "CATEGORY_CONFLICT");
    throw new DirectoryAccessError(503, "DIRECTORY_UNAVAILABLE");
  }
}
async function transaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  return safe(async () => {
    const client = await pool.connect();
    let begun = false;
    let discard = false;
    try {
      await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      begun = true;
      await client.query("SET LOCAL lock_timeout = '1s'");
      await client.query("SET LOCAL statement_timeout = '2s'");
      const result = await action(client);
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
type DirectoryIdentity = CurrentAuthUser & {
  session: { id: string; userId: string; token: string };
  expectedAccountId?: string;
};
async function lockUsers(client: PoolClient, identity: DirectoryIdentity, extraId?: string) {
  const actorId = identity.id;
  const ids = [...new Set([actorId, ...(extraId ? [extraId] : [])])].sort();
  const result = await client.query<CurrentAuthUser>(
    'SELECT id, name, email, "emailVerified", role, approval FROM auth_user WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE',
    [ids],
  );
  const actor = result.rows.find((row) => row.id === actorId);
  eligible(actor);
  if (identity.expectedAccountId !== undefined && actor.id !== identity.expectedAccountId)
    fail(401, "ACCOUNT_IDENTITY_CHANGED");
  const session = await client.query(
    'WITH locked_session AS MATERIALIZED (SELECT id,"expiresAt" FROM auth_session WHERE id=$1 AND "userId"=$2 AND token=$3 FOR UPDATE) SELECT id FROM locked_session WHERE "expiresAt">clock_timestamp()',
    [identity.session.id, actorId, identity.session.token],
  );
  if (session.rowCount !== 1) fail(401, "AUTHENTICATION_REQUIRED");
  return { actor, businessOwner: result.rows.find((row) => row.id === (extraId ?? actorId)) };
}
/** `listed`: the request named `subcategoryIds`, whose wrong entry is a 400 on that field. */
async function classify(client: PoolClient, value: BusinessFields, listed = false): Promise<void> {
  const extras = value.extraSubcategoryIds ?? [];
  const ids = [value.categoryId, ...(value.subcategoryId ? [value.subcategoryId] : []), ...extras];
  const result = await client.query<{ id: string; parent_id: string | null }>(
    "SELECT id, parent_id FROM directory_category WHERE id = ANY($1::uuid[]) ORDER BY id FOR SHARE",
    [ids],
  );
  const category = result.rows.find((row) => row.id === value.categoryId);
  const subcategory = value.subcategoryId
    ? result.rows.find((row) => row.id === value.subcategoryId)
    : null;
  const strangers = [...(value.subcategoryId ? [value.subcategoryId] : []), ...extras].some(
    (id) => result.rows.find((row) => row.id === id)?.parent_id !== value.categoryId,
  );
  if (listed && category && category.parent_id === null && strangers)
    fail(400, "INVALID_DIRECTORY_INPUT", "subcategoryIds");
  if (
    !category ||
    category.parent_id !== null ||
    (value.subcategoryId && (!subcategory || subcategory.parent_id !== category.id)) ||
    // More subcategories only beside a main one, each of the same category (0089).
    (extras.length > 0 && !value.subcategoryId) ||
    extras.some(
      (id) =>
        id === value.subcategoryId ||
        result.rows.find((row) => row.id === id)?.parent_id !== category.id,
    )
  )
    fail(409, "CATEGORY_CONFLICT");
}
async function business(client: Pick<PoolClient, "query">, id: string): Promise<DirectoryBusiness> {
  const result = await client.query<Row>(
    `SELECT ${columns} FROM directory_business b WHERE b.id = $1 AND b.deleted_at IS NULL`,
    [id],
  );
  if (!result.rows[0]) fail(404, "BUSINESS_NOT_FOUND");
  return dto(result.rows[0]);
}
/**
 * Beside the administration's list: who owns each business on the page, and how many businesses
 * each state holds for the same search ("Djelatnosti", the owner's drawing of 2026-12-11).
 */
async function adminListSummary(client: PoolClient, items: DirectoryBusiness[], q: unknown) {
  const owners = (
    await client.query<{ id: string; name: string; email: string }>(
      "SELECT u.id, u.name, u.email FROM auth_user u WHERE u.id = ANY($1::text[])",
      [[...new Set(items.map((item) => item.ownerId))]],
    )
  ).rows;
  const words = typeof q === "string" ? privateSearchWords(q.trim()) : [];
  const search = words.length
    ? `${foldedSearch(privateSearchable)} ILIKE ALL ($1::text[])`
    : "true";
  const counts = (
    await client.query<Record<string, number>>(
      `SELECT count(*) FILTER (WHERE b.status <> 'archived')::int AS "all",
              count(*) FILTER (WHERE b.status = 'pending')::int AS pending,
              count(*) FILTER (WHERE b.status = 'published' AND (b.editorial_revision IS NOT NULL OR EXISTS (SELECT 1 FROM directory_business_image_proposal ip WHERE ip.business_id=b.id)))::int AS changes,
              count(*) FILTER (WHERE b.status = 'published')::int AS published,
              count(*) FILTER (WHERE b.status = 'draft')::int AS draft,
              count(*) FILTER (WHERE b.status = 'published' AND (b.latitude IS NULL OR b.longitude IS NULL))::int AS "missingMap",
              count(*) FILTER (WHERE b.status = 'archived')::int AS archived
         FROM directory_business b WHERE b.deleted_at IS NULL AND ${search}`,
      words.length ? [words] : [],
    )
  ).rows[0];
  return {
    owners: Object.fromEntries(owners.map(({ id, name, email }) => [id, { name, email }])),
    counts,
  };
}
async function lockedBusiness(client: PoolClient, identity: DirectoryIdentity, id: string) {
  const actorId = identity.id;
  const hint = (
    await client.query<{ owner_user_id: string }>(
      "SELECT owner_user_id FROM directory_business WHERE id = $1 AND deleted_at IS NULL",
      [id],
    )
  ).rows[0];
  if (!hint) fail(404, "BUSINESS_NOT_FOUND");
  const users = await lockUsers(client, identity, hint.owner_user_id);
  const result = await client.query<Row>(
    `SELECT ${columns} FROM directory_business b WHERE b.id = $1 AND b.deleted_at IS NULL FOR UPDATE`,
    [id],
  );
  const row = result.rows[0];
  if (row && row.ownerId !== hint.owner_user_id) fail(409, "VERSION_CONFLICT");
  if (!row || (users.actor.role !== "owner" && row.ownerId !== actorId))
    fail(404, "BUSINESS_NOT_FOUND");
  return { ...users, before: dto(row) };
}
function current(before: DirectoryBusiness, expected: number): void {
  if (before.version !== expected) fail(409, "VERSION_CONFLICT");
  if (before.version >= 2147483647) fail(409, "VERSION_EXHAUSTED");
}
function editable(before: DirectoryBusiness): void {
  if (before.status === "archived") fail(409, "BUSINESS_ARCHIVED");
}
/** The account's package decides how many businesses it may keep; the administrator has no limit. */
async function quota(client: PoolClient, user: CurrentAuthUser | undefined): Promise<void> {
  if (!user) fail(404, "ACCOUNT_NOT_FOUND");
  if (user.role === "owner") return;
  const allowance = await readBusinessAllowance(client, user.id);
  // No room at all is the lapsed account's: its free Basic year ended unpaid.
  if (allowance.limit === 0) fail(409, "MEMBERSHIP_LAPSED");
  if (allowance.used >= allowance.limit) fail(409, "BUSINESS_LIMIT_REACHED");
}
async function save(
  client: PoolClient,
  before: DirectoryBusiness,
  value: BusinessFields,
  status: BusinessStatus,
): Promise<DirectoryBusiness> {
  const values: unknown[] = businessKeys.map((key) => value[key]);
  const statusIndex = values.push(status),
    idIndex = values.push(before.id),
    versionIndex = values.push(before.version);
  const assignments = businessKeys.map((key, index) => `${columnMap[key]} = $${index + 1}`);
  const result = await client.query<Row>(
    `UPDATE directory_business b SET ${assignments.join(", ")}, status = $${statusIndex}, version = version + 1, updated_at = now(), published_at = CASE WHEN $${statusIndex} = 'published' THEN COALESCE(published_at, now()) WHEN $${statusIndex} = 'archived' THEN published_at ELSE NULL END, archived_at = CASE WHEN $${statusIndex} = 'archived' THEN now() ELSE NULL END WHERE b.id = $${idIndex} AND b.version = $${versionIndex} RETURNING ${columns}`,
    values,
  );
  if (!result.rows[0]) fail(409, "VERSION_CONFLICT");
  return dto(result.rows[0]);
}
const listed = (input: unknown) => Object.hasOwn(input as object, "subcategoryIds");
type EditorialRevision = NonNullable<DirectoryBusiness["editorialRevision"]>;

/**
 * Removes a business for good, for a caller that holds its row lock, has checked who asks and
 * knows no booking waits on it: the row stays as a mark with nothing of the listing in it, and
 * the owner's content of the business goes.
 */
export async function removeBusinessRow(client: PoolClient, id: string, actorId: string) {
  await clearBusinessImageProposals(client, id);
  await client.query(
    // The listing's own text, contact and location go with the removal itself, and so does
    // "Vlasnica je sestra" and "Usluga samo za žene": the row is not yet removed here, so its guard does
    // not stand in the way.
    `UPDATE directory_business SET deleted_at=now(), deleted_by=$2, status='archived',
      archived_at=COALESCE(archived_at,now()), editorial_revision=NULL, version=version+1, updated_at=now(),
      title='Uklonjena djelatnost', description=NULL, contact_email=NULL, contact_phone=NULL,
      website_url=NULL, address_line=NULL, city=NULL, country_code=NULL, latitude=NULL,
      longitude=NULL, is_verified=false, is_featured=false, sister_led=false,
      women_only_service=false
     WHERE id=$1`,
    [id, actorId],
  );
  // The owner's own content of this business goes now, without deleting the account.
  await client.query("SELECT erase_business_content($1)", [id]);
}

async function stageRevision(
  client: PoolClient,
  before: DirectoryBusiness,
  revision: EditorialRevision,
) {
  const payload = Object.keys(revision).length ? JSON.stringify(revision) : null;
  await client.query(
    "UPDATE directory_business SET editorial_revision=$2::jsonb,version=version+1,updated_at=now() WHERE id=$1",
    [before.id, payload],
  );
  return business(client, before.id);
}

async function saveDetails(
  client: PoolClient,
  id: string,
  details: BusinessDetails,
  version: number,
) {
  await client.query(
    `WITH updated AS (
       UPDATE directory_business_details SET timezone=$2,hours=$3::jsonb,amenities=$4::text[],
         business_version=$5,updated_at=now(),breaks=$6::jsonb,closures=$7::jsonb
         WHERE business_id=$1 RETURNING business_id
     )
     INSERT INTO directory_business_details (business_id,timezone,hours,amenities,business_version,breaks,closures)
     SELECT $1,$2,$3::jsonb,$4::text[],$5,$6::jsonb,$7::jsonb WHERE NOT EXISTS (SELECT 1 FROM updated)`,
    [
      id,
      details.timezone,
      details.hours === null ? null : JSON.stringify(details.hours),
      details.amenities,
      version,
      JSON.stringify(details.breaks ?? []),
      JSON.stringify(details.closures ?? []),
    ],
  );
}

async function audit(
  client: PoolClient,
  actorId: string,
  before: DirectoryBusiness,
  after: DirectoryBusiness,
  action:
    | "publish"
    | "moderate"
    | "owner-update"
    | "approve-changes"
    | "reject-changes"
    | "clear-women-only",
  reason: string | null = null,
) {
  await client.query(
    "INSERT INTO directory_moderation_audit (id, actor_user_id, business_id, action, previous_status, next_status, previous_version, next_version, reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [
      randomUUID(),
      actorId,
      before.id,
      action,
      before.status,
      after.status,
      before.version,
      after.version,
      reason,
    ],
  );
}

/** The note on the audit row of a point the administration set from the stated address. */
export const mapPointAuditReason = "Tačka na mapi postavljena iz navedene adrese.";

export function createDirectoryService({
  accounts,
  auth,
  pool,
}: {
  accounts: AccountService;
  auth: AuthService;
  pool: Pool;
}) {
  const actor = (headers: Headers) =>
    safe(async () => {
      const expectedAccountId = headers.get("X-AhiBizz-Account-ID");
      if (expectedAccountId !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(expectedAccountId))
        fail(400, "INVALID_DIRECTORY_INPUT");
      const value = await accounts.read(headers);
      eligible(value);
      const signed = await auth.api.getSession({
        headers,
        query: { disableCookieCache: true, disableRefresh: true },
      });
      if (!signed?.session || signed.session.userId !== value.id || signed.user.id !== value.id)
        fail(401, "AUTHENTICATION_REQUIRED");
      return {
        ...value,
        session: signed.session,
        ...(expectedAccountId === null ? {} : { expectedAccountId }),
      };
    });
  return {
    ...createPublicDirectoryService({ database: pool }),
    async createCategory(headers: Headers, input: unknown): Promise<DirectoryCategory> {
      const value = object(input, [
        "name",
        "slug",
        "parentId",
        "vehicleRental",
        "accommodation",
        "booking",
      ]);
      if (
        (value.booking !== undefined && typeof value.booking !== "boolean") ||
        (value.vehicleRental !== undefined && typeof value.vehicleRental !== "boolean") ||
        (value.accommodation !== undefined && typeof value.accommodation !== "boolean")
      )
        fail(400, "INVALID_DIRECTORY_INPUT");
      const name = text(value.name, 80),
        slug = text(value.slug, 80),
        parentId =
          value.parentId === undefined || value.parentId === null ? null : uuid(value.parentId);
      if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) fail(400, "INVALID_DIRECTORY_INPUT");
      const identity = await actor(headers);
      return transaction(pool, async (client) => {
        const { actor: currentActor } = await lockUsers(client, identity);
        owner(currentActor);
        let inheritedRental = false;
        let inheritedAccommodation = false;
        let inheritedBooking = false;
        if (parentId) {
          const parent = (
            await client.query<{
              parent_id: string | null;
              vehicle_rental: boolean;
              accommodation: boolean;
              booking: boolean;
            }>(
              "SELECT parent_id, vehicle_rental, accommodation, booking FROM directory_category WHERE id = $1 FOR SHARE",
              [parentId],
            )
          ).rows[0];
          if (!parent || parent.parent_id !== null) fail(409, "CATEGORY_CONFLICT");
          inheritedRental = parent.vehicle_rental;
          inheritedAccommodation = parent.accommodation;
          inheritedBooking = parent.booking;
        }
        return (
          await client.query<DirectoryCategory>(
            `INSERT INTO directory_category (id,name,slug,parent_id,vehicle_rental,accommodation,booking) VALUES ($1,$2,$3,$4,$5,$6,$9)
             RETURNING id,name,slug,parent_id AS "parentId",(vehicle_rental OR $7::boolean) AS "vehicleRental", (accommodation OR $8::boolean) AS accommodation, (booking OR $10::boolean) AS booking`,
            [
              randomUUID(),
              name,
              slug,
              parentId,
              value.vehicleRental ?? false,
              value.accommodation ?? false,
              inheritedRental,
              inheritedAccommodation,
              value.booking ?? false,
              inheritedBooking,
            ],
          )
        ).rows[0] as DirectoryCategory;
      });
    },
    async listOwn(headers: Headers, input: unknown = {}) {
      const identity = await actor(headers);
      return transaction(pool, async (client) => {
        const { actor: currentActor } = await lockUsers(client, identity);
        const list = await listDirectory(client, input, "b.owner_user_id = $1", [currentActor.id]);
        // "1.248 pregleda": each business's share of the number the overview sums.
        const views = new Map(
          (
            await client.query<{ id: string; views: number }>(
              `SELECT b.id, ${businessOwnViews30("b.id")} AS views FROM directory_business b WHERE b.id = ANY($1::uuid[])`,
              [list.items.map((item) => item.id)],
            )
          ).rows.map((row) => [row.id, row.views]),
        );
        return {
          ...list,
          items: list.items.map((item) => ({ ...item, views: views.get(item.id) ?? 0 })),
        };
      });
    },
    async listAdmin(headers: Headers, input: unknown = {}) {
      const identity = await actor(headers);
      return transaction(pool, async (client) => {
        const { actor: currentActor } = await lockUsers(client, identity);
        owner(currentActor);
        const { map, id, changes, ...filters } = object(input, [
          "q",
          "page",
          "pageSize",
          "categoryId",
          "subcategoryId",
          "status",
          "map",
          "id",
          "changes",
        ]);
        let list: Awaited<ReturnType<typeof listDirectory>>;
        if (id !== undefined) {
          // One business in whatever state it is, for the administration's card ("Otvori").
          if (map !== undefined || changes !== undefined || filters.status !== undefined)
            fail(400, "INVALID_DIRECTORY_INPUT");
          const key = uuid(id);
          const status = (
            await client.query<{ status: string }>(
              "SELECT status FROM directory_business WHERE id=$1 AND deleted_at IS NULL",
              [key],
            )
          ).rows[0]?.status;
          return status
            ? listDirectory(client, { ...filters, status }, "b.id = $1", [key])
            : listDirectory(client, filters, "false", []);
        }
        if (changes !== undefined) {
          if (changes !== "1" || map !== undefined || filters.status !== undefined)
            fail(400, "INVALID_DIRECTORY_INPUT");
          list = await listDirectory(
            client,
            { ...filters, status: "published" },
            "(b.editorial_revision IS NOT NULL OR EXISTS (SELECT 1 FROM directory_business_image_proposal ip WHERE ip.business_id=b.id))",
            [],
          );
        } else if (map === undefined) list = await listDirectory(client, filters, "true", []);
        else {
          if (map !== "missing" || (filters.status !== undefined && filters.status !== "published"))
            fail(400, "INVALID_DIRECTORY_INPUT");
          list = await listDirectory(
            client,
            { ...filters, status: "published" },
            "(b.latitude IS NULL OR b.longitude IS NULL)",
            [],
          );
        }
        return { ...list, ...(await adminListSummary(client, list.items, filters.q)) };
      });
    },
    /**
     * "Tačke na mapi" (the owner's decision of 2026-12-05), for the administration only: the
     * published businesses that state an address and have no point on the map.
     */
    async listWithoutMapPoint(
      headers: Headers,
    ): Promise<{ businesses: MapPointBusiness[]; more: boolean }> {
      const identity = await actor(headers);
      return transaction(pool, async (client) => {
        const { actor: currentActor } = await lockUsers(client, identity);
        owner(currentActor);
        const result = await client.query<MapPointBusiness>(
          `SELECT id, title, address_line AS "addressLine", city, country_code AS "countryCode",
                  version
             FROM directory_business
            WHERE status='published' AND deleted_at IS NULL
              AND (latitude IS NULL OR longitude IS NULL)
              AND btrim(COALESCE(address_line,'')) <> ''
            ORDER BY lower(title), id LIMIT 201`,
        );
        return { businesses: result.rows.slice(0, 200), more: result.rows.length > 200 };
      });
    },
    /**
     * Sets the point of each named business exactly as the administration's own edit of a
     * published business does (`update`): the same bounds, category check and version step, and
     * the same "owner-update" audit row, here with a note. Each business is its own
     * transaction. Only a point that is still empty is filled: a business that meanwhile got a
     * point, changed (another version), left publication, lost its address or waits for a review
     * of its fields is skipped and named. No mail, no notice, no mark.
     */
    async setMapPoints(headers: Headers, input: unknown): Promise<{ results: MapPointWrite[] }> {
      // Who asks comes first: nobody else's request is read, let alone a business touched.
      const identity = await actor(headers);
      await transaction(pool, async (client) => {
        owner((await lockUsers(client, identity)).actor);
      });
      const items = mapPointItems(input);
      const results: MapPointWrite[] = [];
      for (const item of items) {
        const skipped = (reason: string): MapPointWrite => ({
          businessId: item.businessId,
          result: "skipped",
          reason,
        });
        try {
          results.push(
            await transaction(pool, async (client): Promise<MapPointWrite> => {
              const { actor: currentActor, before } = await lockedBusiness(
                client,
                identity,
                item.businessId,
              );
              owner(currentActor);
              if (before.status !== "published") return skipped("NOT_PUBLISHED");
              if (before.latitude !== null || before.longitude !== null)
                return skipped("HAS_POINT");
              if (!hasTypedAddress(before)) return skipped("NO_ADDRESS");
              current(before, item.version);
              if (before.editorialRevision?.fields) return skipped("REVIEW_REQUIRED");
              const next = completeFields({
                ...fields(before),
                latitude: item.latitude,
                longitude: item.longitude,
              });
              await classify(client, next);
              const after = await save(client, before, next, before.status);
              await audit(
                client,
                currentActor.id,
                before,
                after,
                "owner-update",
                mapPointAuditReason,
              );
              return { businessId: item.businessId, result: "set", version: after.version };
            }),
          );
        } catch (error) {
          // A refusal of the person who asks ends the run; what was set before it stays set.
          if (!(error instanceof DirectoryAccessError) || [401, 403].includes(error.status))
            throw error;
          results.push(
            skipped(
              error.status === 404 ? "NOT_FOUND" : error.status === 409 ? error.code : "FAILED",
            ),
          );
        }
      }
      return { results };
    },
    async pending(headers: Headers, input: unknown = {}) {
      const identity = await actor(headers);
      object(input, ["q", "page", "pageSize"]);
      return transaction(pool, async (client) => {
        const { actor: currentActor } = await lockUsers(client, identity);
        owner(currentActor);
        return listDirectory(
          client,
          input,
          "(b.status='pending' OR b.editorial_revision IS NOT NULL OR EXISTS (SELECT 1 FROM directory_business_image_proposal ip WHERE ip.business_id=b.id))",
          [],
        );
      });
    },
    async readOwn(headers: Headers, id: string) {
      const identity = await actor(headers),
        key = uuid(id);
      return transaction(
        pool,
        async (client) => (await lockedBusiness(client, identity, key)).before,
      );
    },
    async create(headers: Headers, input: unknown, requestId: string): Promise<DirectoryBusiness> {
      const value = completeFields(businessInput(input, true) as BusinessFields),
        operation = uuid(requestId);
      const fingerprint = createHash("sha256")
        .update(JSON.stringify(businessKeys.map((key) => value[key])))
        .digest("hex");
      const identity = await actor(headers);
      return transaction(pool, async (client) => {
        const { actor: currentActor } = await lockUsers(client, identity);
        const replay = (
          await client.query<{ fingerprint: string; business_id: string }>(
            "SELECT fingerprint,business_id FROM directory_create_commands WHERE actor_user_id = $1 AND request_id = $2",
            [currentActor.id, operation],
          )
        ).rows[0];
        if (replay) {
          if (replay.fingerprint !== fingerprint) fail(409, "IDEMPOTENCY_CONFLICT");
          return business(client, replay.business_id);
        }
        await quota(client, currentActor);
        await classify(client, value, listed(input));
        const id = randomUUID(),
          values = [id, currentActor.id, ...businessKeys.map((key) => value[key])];
        const names = ["id", "owner_user_id", ...businessKeys.map((key) => columnMap[key])];
        await client.query(
          `INSERT INTO directory_business (${names.join(",")}) VALUES (${values.map((_, index) => `$${index + 1}`).join(",")})`,
          values,
        );
        await client.query(
          "INSERT INTO directory_create_commands (actor_user_id,request_id,fingerprint,business_id) VALUES ($1,$2,$3,$4)",
          [currentActor.id, operation, fingerprint, id],
        );
        return business(client, id);
      });
    },
    async update(headers: Headers, id: string, input: unknown) {
      const value = businessInput(input, false),
        identity = await actor(headers),
        key = uuid(id);
      return transaction(pool, async (client) => {
        const { actor: currentActor, before } = await lockedBusiness(client, identity, key);
        current(before, value.expectedVersion as number);
        editable(before);
        const { expectedVersion: _version, ...patch } = value;
        const reviewing = before.status === "published" && currentActor.role === "member";
        const previous = reviewing
          ? { ...fields(before), ...before.editorialRevision?.fields }
          : fields(before);
        const next = completeFields({ ...previous, ...patch });
        // An edit that does not send the list keeps only what still fits the new choice.
        if (!Object.hasOwn(patch, "extraSubcategoryIds"))
          next.extraSubcategoryIds =
            next.categoryId === previous.categoryId && next.subcategoryId
              ? (previous.extraSubcategoryIds ?? []).filter((id) => id !== next.subcategoryId)
              : [];
        if (businessKeys.every((key) => same(previous[key], next[key]))) return before;
        mapPoint(before.status, before.status, fields(before), next);
        await classify(client, next, listed(input));
        if (reviewing) {
          const revision = { ...before.editorialRevision };
          const differences = Object.fromEntries(
            businessKeys
              .filter((key) => !same(before[key], next[key]))
              .map((key) => [key, next[key]]),
          );
          if (Object.keys(differences).length) revision.fields = differences;
          else delete revision.fields;
          return stageRevision(client, before, revision);
        }
        if (before.editorialRevision?.fields) fail(409, "REVIEW_REQUIRED");
        const after = await save(client, before, next, before.status);
        if (currentActor.role === "owner" && before.status === "published")
          await audit(client, currentActor.id, before, after, "owner-update");
        return after;
      });
    },
    async readDetails(headers: Headers, id: string) {
      const identity = await actor(headers),
        key = uuid(id);
      return transaction(
        pool,
        async (client) => (await lockedBusiness(client, identity, key)).before,
      );
    },
    async updateDetails(headers: Headers, id: string, input: unknown) {
      const raw = object(input, ["expectedVersion", "details"]),
        expected = expectedVersion(raw.expectedVersion);
      let details: BusinessDetails;
      try {
        details = readBusinessDetails(raw.details);
      } catch {
        fail(400, "INVALID_BUSINESS_DETAILS");
      }
      const identity = await actor(headers),
        key = uuid(id);
      return transaction(pool, async (client) => {
        const { actor: currentActor, before } = await lockedBusiness(client, identity, key);
        current(before, expected);
        editable(before);
        const reviewing = before.status === "published" && currentActor.role === "member";
        // One shape for every comparison below: all five keys, in this order.
        const whole = (value: BusinessDetails, kept?: BusinessDetails): BusinessDetails => ({
          timezone: value.timezone,
          hours: value.hours,
          amenities: value.amenities,
          breaks: value.breaks ?? kept?.breaks ?? [],
          closures: value.closures ?? kept?.closures ?? [],
        });
        const approved = whole(readBusinessDetails(before.details ?? emptyBusinessDetails()));
        const previous =
          reviewing && before.editorialRevision?.details
            ? whole(readBusinessDetails(before.editorialRevision.details))
            : approved;
        // A day off that has already passed is dropped from what the client sends, so an old one
        // never refuses a save. A client that sends no breaks or closures (the web form) keeps
        // the stored ones as they are.
        const today = dateKey(new Date(), details.timezone ?? "Europe/Sarajevo");
        if (details.closures)
          details.closures = details.closures.filter((closure) => closure.to >= today);
        details = whole(details, previous);
        if (JSON.stringify(previous) === JSON.stringify(details)) return before;
        if (reviewing) {
          const revision = { ...before.editorialRevision };
          if (JSON.stringify(approved) === JSON.stringify(details)) delete revision.details;
          else revision.details = details;
          return stageRevision(client, before, revision);
        }
        if (before.editorialRevision?.details) fail(409, "REVIEW_REQUIRED");
        const after = await save(client, before, fields(before), before.status);
        await saveDetails(client, key, details, after.version);
        if (currentActor.role === "owner" && before.status === "published")
          await audit(client, currentActor.id, before, after, "owner-update");
        return business(client, key);
      });
    },
    /**
     * "Vlasnica je sestra" is the owner's own statement: live at once, outside review, verification,
     * packages and promotions. Only the owner of the business may switch it on; the
     * administration may only take it off. The caller must hold the current version, but the
     * statement does not make a new one: a version step would drop the administration's note on a
     * returned draft and the decision shown on a reviewed edit, which only an edit should do.
     */
    async setSisterLed(headers: Headers, id: string, input: unknown) {
      const value = sisterLedInput(input),
        identity = await actor(headers),
        key = uuid(id);
      return transaction(pool, async (client) => {
        const { actor: currentActor, before } = await lockedBusiness(client, identity, key);
        current(before, value.expectedVersion);
        // Taking the mark off is never refused: archiving must not keep a disputed mark for later.
        if (value.sisterLed) editable(before);
        if (value.sisterLed && before.ownerId !== currentActor.id)
          fail(403, "SISTER_MARK_OWNER_ONLY");
        if ((before.sisterLed === true) === value.sisterLed) return before;
        const result = await client.query(
          "UPDATE directory_business SET sister_led=$2, updated_at=now() WHERE id=$1 AND version=$3",
          [key, value.sisterLed, before.version],
        );
        if (result.rowCount !== 1) fail(409, "VERSION_CONFLICT");
        return business(client, key);
      });
    },
    /**
     * "Usluga samo za žene" follows "Vlasnica je sestra": the owner's own statement, live at once and
     * outside review, verification, packages and promotions. Only the owner may switch it on;
     * anyone else allowed to manage the business may only take it off, and that clearing leaves
     * an audit row (migration 0074) with the version and status unchanged. An archived listing
     * has no audit status, so the administration cannot clear its mark here.
     */
    async setWomenOnlyService(headers: Headers, id: string, input: unknown) {
      const value = womenOnlyServiceInput(input),
        identity = await actor(headers),
        key = uuid(id);
      return transaction(pool, async (client) => {
        const { actor: currentActor, before } = await lockedBusiness(client, identity, key);
        current(before, value.expectedVersion);
        const owner = before.ownerId === currentActor.id;
        if (value.womenOnlyService) editable(before);
        if (value.womenOnlyService && !owner) fail(403, "WOMEN_ONLY_OWNER_ONLY");
        if ((before.womenOnlyService === true) === value.womenOnlyService) return before;
        if (!owner) editable(before);
        const result = await client.query(
          "UPDATE directory_business SET women_only_service=$2, updated_at=now() WHERE id=$1 AND version=$3",
          [key, value.womenOnlyService, before.version],
        );
        if (result.rowCount !== 1) fail(409, "VERSION_CONFLICT");
        const after = await business(client, key);
        if (!owner) await audit(client, currentActor.id, before, after, "clear-women-only");
        return after;
      });
    },
    async publish(headers: Headers, id: string, input: unknown) {
      const expected = versionInput(input),
        identity = await actor(headers),
        key = uuid(id);
      return transaction(pool, async (client) => {
        const {
          actor: currentActor,
          businessOwner,
          before,
        } = await lockedBusiness(client, identity, key);
        current(before, expected);
        editable(before);
        // The third warning keeps a business a draft until a decision to lift it (0071).
        if (before.suspended) fail(409, "BUSINESS_SUSPENDED");
        eligible(businessOwner);
        await classify(client, fields(before));
        if (before.status === "published") return before;
        const status = currentActor.role === "owner" ? "published" : "pending";
        if (before.status === status) return before;
        mapPoint(before.status, status, fields(before), fields(before));
        const after = await save(client, before, fields(before), status);
        await audit(client, currentActor.id, before, after, "publish");
        // "Poslana na pregled" to the owner; the administration publishing someone's business
        // directly tells its owner it is out.
        if (status === "pending")
          await queueNotice(client, "business-submitted", after.ownerId, {
            businessId: after.id,
            businessVersion: after.version,
          });
        else if (after.ownerId !== currentActor.id)
          await queueNotice(client, "business-published", after.ownerId, {
            businessId: after.id,
            businessVersion: after.version,
          });
        return after;
      });
    },
    async archive(headers: Headers, id: string, input: unknown) {
      const expected = versionInput(input),
        identity = await actor(headers),
        key = uuid(id);
      return transaction(pool, async (client) => {
        const { before } = await lockedBusiness(client, identity, key);
        current(before, expected);
        if (before.status === "archived") return before;
        return save(client, before, fields(before), "archived");
      });
    },
    async remove(headers: Headers, id: string, input: unknown) {
      const expected = versionInput(input),
        identity = await actor(headers),
        key = uuid(id);
      return transaction(pool, async (client) => {
        const { actor: currentActor, before } = await lockedBusiness(client, identity, key);
        current(before, expected);
        // Booking and sales creation take this same business lock before writing.
        const { rows } = await client.query<{
          bookings: boolean;
        }>(
          `SELECT
            (EXISTS (SELECT 1 FROM booking_entry WHERE business_id=$1 AND kind<>'block'
                 AND status IN ('requested','confirmed'))
              OR EXISTS (SELECT 1 FROM rental_booking WHERE business_id=$1 AND kind='customer'
                 AND status IN ('requested','confirmed') AND ends_at>now())
              OR EXISTS (SELECT 1 FROM stay_booking WHERE business_id=$1 AND kind='customer'
                 AND status IN ('requested','confirmed') AND check_out>(now() AT TIME ZONE timezone)::date)) AS bookings`,
          [key],
        );
        const obligations = rows[0];
        if (!obligations) fail(503, "DIRECTORY_UNAVAILABLE");
        if (obligations.bookings) fail(409, "BUSINESS_HAS_BOOKINGS");
        await removeBusinessRow(client, key, currentActor.id);
        return { deleted: true as const };
      });
    },
    async recover(headers: Headers, id: string, input: unknown) {
      const expected = versionInput(input),
        identity = await actor(headers),
        key = uuid(id);
      return transaction(pool, async (client) => {
        const { businessOwner, before } = await lockedBusiness(client, identity, key);
        current(before, expected);
        if (before.status !== "archived") fail(409, "BUSINESS_NOT_ARCHIVED");
        await quota(client, businessOwner);
        await classify(client, fields(before));
        return save(client, before, fields(before), restoredStatus(before));
      });
    },
    async moderate(headers: Headers, id: string, input: unknown) {
      const value = object(input, ["status", "expectedVersion", "reason"]),
        expected = expectedVersion(value.expectedVersion);
      if (
        !["published", "draft", "approve-changes", "reject-changes"].includes(
          value.status as string,
        )
      )
        fail(400, "INVALID_DIRECTORY_INPUT");
      const reason = value.reason === undefined ? null : text(value.reason, 500, true);
      if (
        (value.status === "draft" || value.status === "reject-changes") &&
        (!reason || reason.length < 2)
      )
        fail(400, "INVALID_DIRECTORY_INPUT");
      const identity = await actor(headers),
        key = uuid(id);
      return transaction(pool, async (client) => {
        const {
          actor: currentActor,
          businessOwner,
          before,
        } = await lockedBusiness(client, identity, key);
        owner(currentActor);
        current(before, expected);
        editable(before);
        if (
          before.suspended &&
          (value.status === "published" || value.status === "approve-changes")
        )
          fail(409, "BUSINESS_SUSPENDED");
        if (value.status === "approve-changes" || value.status === "reject-changes") {
          if (before.status !== "published" || (!before.editorialRevision && !before.pendingMedia))
            fail(409, "NO_PENDING_CHANGES");
          const approving = value.status === "approve-changes";
          const next = approving
            ? completeFields({ ...fields(before), ...before.editorialRevision?.fields })
            : fields(before);
          if (approving) {
            eligible(businessOwner);
            mapPoint(before.status, "published", fields(before), next);
            await classify(client, next);
          }
          await client.query("UPDATE directory_business SET editorial_revision=NULL WHERE id=$1", [
            key,
          ]);
          const after = await save(client, before, next, "published");
          if (approving) {
            if (before.editorialRevision?.details)
              await saveDetails(client, key, before.editorialRevision.details, after.version);
            if (before.pendingMedia) await applyBusinessImageProposals(client, key);
          } else if (before.pendingMedia) await clearBusinessImageProposals(client, key);
          await audit(client, currentActor.id, before, after, value.status, reason);
          // Rejected changes are told to the owner with the reason, as a return is below.
          if (!approving && after.ownerId !== currentActor.id)
            await queueNotice(client, "business-changes-rejected", after.ownerId, {
              businessId: after.id,
              businessVersion: after.version,
            });
          return business(client, key);
        }
        if (value.status === "published") {
          eligible(businessOwner);
          mapPoint(before.status, "published", fields(before), fields(before));
          await classify(client, fields(before));
        }
        if (before.status === value.status) return before;
        const after = await save(
          client,
          before,
          fields(before),
          value.status as "published" | "draft",
        );
        await audit(client, currentActor.id, before, after, "moderate", reason);
        // Published, or returned to a draft from the queue or from publication, told to the
        // owner; the administration's own business needs no mail about its own decision.
        if (after.ownerId !== currentActor.id)
          await queueNotice(
            client,
            value.status === "published" ? "business-published" : "business-returned",
            after.ownerId,
            { businessId: after.id, businessVersion: after.version },
          );
        return business(client, after.id);
      });
    },
  };
}

export type DirectoryService = ReturnType<typeof createDirectoryService>;
let directoryService: DirectoryService | undefined;
export function getDirectoryService(): DirectoryService | null {
  if (directoryService) return directoryService;
  const accounts = getAccountService(),
    auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!accounts || !auth || !pool) return null;
  directoryService = createDirectoryService({ accounts, auth, pool });
  return directoryService;
}
