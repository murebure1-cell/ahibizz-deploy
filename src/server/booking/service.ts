import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  type BookingEntry,
  type BookingServiceOption,
  type BookingSettings,
  type BookingSlot,
  type BookingStaff,
  type BookingStatus,
  type BookingWindow,
  longestJob,
  type PublicBookingConfiguration,
} from "../../lib/booking";
import { addDays, dailySlots, dateKey, dayBounds } from "../../lib/booking-time";
import type { BusinessBreak, BusinessClosure } from "../../lib/business-details";
import type { RequestAddon } from "../../lib/offer-items";
import {
  AccountAccessError,
  type AccountService,
  type AuthService,
  getAccountService,
  getAuthService,
} from "../auth";
import { type CurrentAuthUser, getAuthDatabasePool } from "../auth/service";
import { readBusinessFigures } from "../badges/figures";
import {
  announceBookingChange,
  type BookingChange,
  type BookingChangeNotifier,
  bookingMailNotifier,
} from "../booking-mail";
import { writeBookingMessage } from "../messaging/service";
import { chosenAddons } from "../request-addons";
import { admitRequest } from "../request-limits";
import {
  BookingAccessError,
  fail,
  manualInput,
  mineInput,
  rangeInput,
  requestInput,
  settingsInput,
  slotInput,
  transitionInput,
  uuid,
} from "./validation";

type Query = Pick<PoolClient, "query">;
type BookingIdentity = CurrentAuthUser & {
  session: { id: string; userId: string; token: string };
  expectedAccountId?: string;
};
type Business = { id: string; owner_user_id: string; title: string; status: string };
type EntryRow = Omit<
  BookingEntry,
  "startsAt" | "endsAt" | "proposedStartsAt" | "proposedEndsAt"
> & {
  startsAt: Date;
  endsAt: Date;
  proposedStartsAt: Date | null;
  proposedEndsAt: Date | null;
  businessOwnerId: string;
};
const serviceColumns =
  'id, name, duration_minutes AS "durationMinutes", price_minor AS "priceMinor", active, description, photo_slots::int[] AS "photoSlots"';
const entryColumns =
  'e.id, e.business_id AS "businessId", e.business_title AS "businessTitle", e.business_owner_user_id AS "businessOwnerId", e.timezone, e.kind, e.service_id AS "serviceId", e.service_name AS "serviceName", e.duration_minutes AS "durationMinutes", e.price_minor AS "priceMinor", e.starts_at AS "startsAt", e.ends_at AS "endsAt", e.status, e.version, e.customer_user_id AS "customerId", e.client_name AS "clientName", e.client_email AS "clientEmail", e.client_phone AS "clientPhone", e.staff_id AS "staffId", e.staff_name AS "staffName", e.staff_woman AS "staffWoman", e.women_only AS "womenOnly", e.addons, e.note, e.parallel, e.proposed_starts_at AS "proposedStartsAt", e.proposed_ends_at AS "proposedEndsAt"';
// The owner's calendar only: business $1 up to $3. Which visit this is: confirmed and held
// appointments of the same client before this one, plus this one; a member is matched by account,
// a client the owner wrote in by phone (unknown without one). One pass over the business's
// entries. The photo is the one her public profile shows.
const calendarVisits = `SELECT id, (1 + count(*) FILTER (WHERE status IN ('confirmed','completed')) OVER (
    PARTITION BY kind, COALESCE(customer_user_id, regexp_replace(client_phone,'[^0-9+]','','g'))
    ORDER BY starts_at, id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING))::int AS visit
  FROM booking_entry WHERE business_id=$1 AND starts_at<$3
    AND (kind='customer' OR (kind='manual' AND client_phone IS NOT NULL))`;
const calendarColumns = `${entryColumns}, v.visit AS "visitCount",
  (SELECT i.version FROM personal_profile pp
     JOIN personal_profile_image i ON i.user_id=pp.user_id AND i.kind='photo'
     JOIN auth_user cu ON cu.id=pp.user_id
   WHERE pp.user_id=e.customer_user_id AND pp.is_public AND cu.approval='approved'
     AND cu."emailVerified" AND cu.role IN ('member','owner')) AS "clientPhotoVersion"`;

function eligible(user: CurrentAuthUser | undefined): asserts user is CurrentAuthUser {
  if (!user) fail(401, "AUTHENTICATION_REQUIRED");
  if (
    user.approval !== "approved" ||
    !user.emailVerified ||
    !["member", "owner"].includes(user.role)
  )
    fail(403, "ACCOUNT_ACCESS_DENIED");
}
function owner(actor: CurrentAuthUser, business: Business): void {
  if (actor.role !== "owner" && actor.id !== business.owner_user_id)
    fail(403, "BOOKING_OWNER_REQUIRED");
}
function visible(business: Business, businessOwner: CurrentAuthUser | undefined): void {
  if (
    business.status !== "published" ||
    !businessOwner ||
    businessOwner.approval !== "approved" ||
    !businessOwner.emailVerified ||
    !["member", "owner"].includes(businessOwner.role)
  )
    fail(404, "BUSINESS_NOT_FOUND");
}
async function safe<T>(body: () => Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (error) {
    if (error instanceof BookingAccessError) throw error;
    if (error instanceof AccountAccessError)
      throw new BookingAccessError(error.status, error.code, error.retryAfter);
    if (error && typeof error === "object" && "code" in error && error.code === "23P01")
      fail(409, "SLOT_UNAVAILABLE");
    throw new BookingAccessError(503, "BOOKING_UNAVAILABLE");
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
      await client.query("SET LOCAL lock_timeout = '2s'");
      await client.query("SET LOCAL statement_timeout = '3s'");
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
async function business(query: Query, id: string): Promise<Business> {
  const row = (
    await query.query<Business>(
      "SELECT id, owner_user_id, title, status FROM directory_business b WHERE id = $1 AND b.deleted_at IS NULL",
      [id],
    )
  ).rows[0];
  if (!row) fail(404, "BUSINESS_NOT_FOUND");
  return row;
}
async function publicBusiness(query: Query, id: string): Promise<Business> {
  const row = (
    await query.query<Business>(
      "SELECT b.id, b.owner_user_id, b.title, b.status FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id WHERE b.id = $1 AND b.status = 'published' AND u.approval = 'approved' AND u.\"emailVerified\" = true AND u.role IN ('member','owner')",
      [id],
    )
  ).rows[0];
  if (!row) fail(404, "BUSINESS_NOT_FOUND");
  return row;
}
async function authority(client: PoolClient, identity: BookingIdentity, extra: string[] = []) {
  const actorId = identity.id;
  const ids = [...new Set([actorId, ...extra])].sort();
  const users = (
    await client.query<CurrentAuthUser>(
      'SELECT id, name, email, "emailVerified", role, approval FROM auth_user WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE',
      [ids],
    )
  ).rows;
  const actor = users.find((row) => row.id === actorId);
  eligible(actor);
  if (identity.expectedAccountId !== undefined && actor.id !== identity.expectedAccountId)
    fail(401, "ACCOUNT_IDENTITY_CHANGED");
  const session = await client.query(
    'WITH locked_session AS MATERIALIZED (SELECT id,"expiresAt" FROM auth_session WHERE id=$1 AND "userId"=$2 AND token=$3 FOR UPDATE) SELECT id FROM locked_session WHERE "expiresAt">clock_timestamp()',
    [identity.session.id, actorId, identity.session.token],
  );
  if (session.rowCount !== 1) fail(401, "AUTHENTICATION_REQUIRED");
  return { actor, users };
}
async function context(
  client: PoolClient,
  identity: BookingIdentity,
  businessId: string,
  extra: string[] = [],
) {
  const hint = await business(client, businessId);
  const { actor, users } = await authority(client, identity, [hint.owner_user_id, ...extra]);
  const locked = (
    await client.query<Business>(
      "SELECT id, owner_user_id, title, status FROM directory_business b WHERE id = $1 AND b.deleted_at IS NULL FOR UPDATE",
      [businessId],
    )
  ).rows[0];
  if (!locked || locked.owner_user_id !== hint.owner_user_id) fail(409, "VERSION_CONFLICT");
  return {
    actor,
    business: locked,
    businessOwner: users.find((row) => row.id === locked.owner_user_id),
  };
}
async function settings(query: Query, businessId: string): Promise<BookingSettings> {
  const row = (
    await query.query<{
      enabled: boolean;
      timezone: string;
      version: number;
      windows: BookingWindow[];
      service_ids: string[];
      manual_confirm: boolean;
      buffer_minutes: number;
    }>(
      "SELECT enabled, timezone, version, windows, service_ids, manual_confirm, buffer_minutes FROM booking_settings WHERE business_id = $1",
      [businessId],
    )
  ).rows[0];
  if (!row)
    return {
      enabled: false,
      timezone: "Europe/Sarajevo",
      version: 0,
      windows: [],
      services: [],
      staff: [],
      manualConfirm: true,
      bufferMinutes: 0,
    };
  const services = (
    await query.query<BookingServiceOption>(
      `SELECT ${serviceColumns} FROM booking_service WHERE business_id = $1 AND id = ANY($2::uuid[]) ORDER BY array_position($2::uuid[], id)`,
      [businessId, row.service_ids],
    )
  ).rows;
  // A person taken off the list is deleted; appointments keep their own copy of the name.
  const staff = (
    await query.query<BookingStaff>(
      "SELECT id, name, title, woman FROM booking_staff WHERE business_id = $1 ORDER BY position, created_at, id",
      [businessId],
    )
  ).rows;
  return {
    enabled: row.enabled,
    timezone: row.timezone,
    version: row.version,
    windows: row.windows,
    services,
    staff,
    manualConfirm: row.manual_confirm,
    bufferMinutes: row.buffer_minutes,
  };
}
/** The approved breaks and days off of the business (directory details, migration 0117). */
async function daysOff(query: Query, businessId: string) {
  const row = (
    await query.query<{ breaks: BusinessBreak[]; closures: BusinessClosure[] }>(
      "SELECT breaks, closures FROM directory_business_details WHERE business_id = $1",
      [businessId],
    )
  ).rows[0];
  return { breaks: row?.breaks ?? [], closures: row?.closures ?? [] };
}
function publicSettings(value: BookingSettings): PublicBookingConfiguration {
  const services = value.services
    .filter((row) => row.active)
    .map(({ active: _active, ...row }) => row);
  const enabled = value.enabled && value.windows.length > 0 && services.length > 0;
  return {
    enabled,
    timezone: value.timezone,
    version: value.version,
    services: enabled ? services : [],
    staff: enabled ? (value.staff ?? []) : [],
  };
}
function activeService(value: BookingSettings, id: string): BookingServiceOption {
  const service = value.services.find((row) => row.id === id && row.active);
  if (!service) fail(404, "BOOKING_SERVICE_NOT_FOUND");
  return service;
}
function entryDto(row: EntryRow): BookingEntry {
  const {
    businessOwnerId: _owner,
    startsAt,
    endsAt,
    proposedStartsAt,
    proposedEndsAt,
    ...value
  } = row;
  return {
    ...value,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    proposedStartsAt: proposedStartsAt?.toISOString() ?? null,
    proposedEndsAt: proposedEndsAt?.toISOString() ?? null,
  };
}
async function entry(query: Query, id: string, lock = false): Promise<EntryRow> {
  const row = (
    await query.query<EntryRow>(
      `SELECT ${entryColumns} FROM booking_entry e WHERE e.id = $1${lock ? " FOR UPDATE" : ""}`,
      [id],
    )
  ).rows[0];
  if (!row) fail(404, "BOOKING_NOT_FOUND");
  return row;
}
async function occupied(
  query: Query,
  businessId: string,
  from: string,
  to: string,
): Promise<BookingSlot[]> {
  const rows = (
    await query.query<{ starts_at: Date; ends_at: Date }>(
      "SELECT starts_at, ends_at FROM booking_entry WHERE business_id = $1 AND status IN ('requested','confirmed') AND starts_at < $3 AND ends_at > $2 ORDER BY starts_at LIMIT 5001",
      [businessId, from, to],
    )
  ).rows;
  if (rows.length > 5000) fail(503, "BOOKING_CAPACITY_EXCEEDED");
  return rows.map((row) => ({
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
  }));
}
async function generatedSlots(
  query: Query,
  businessId: string,
  config: BookingSettings,
  service: BookingServiceOption,
  date: string,
  clock: Date,
  all = false,
) {
  const today = dateKey(clock, config.timezone);
  if (date < today || date > addDays(today, 90)) fail(400, "INVALID_BOOKING_INPUT");
  const bounds = dayBounds(date, config.timezone);
  if (!bounds) fail(400, "INVALID_BOOKING_INPUT");
  const bufferMinutes = config.bufferMinutes ?? 0;
  // An appointment just over midnight still keeps its buffer inside this day.
  const edge = (iso: string, minutes: number) =>
    new Date(Date.parse(iso) + minutes * 60000).toISOString();
  return dailySlots({
    date,
    timezone: config.timezone,
    windows: config.windows,
    durationMinutes: service.durationMinutes,
    occupied: await occupied(
      query,
      businessId,
      edge(bounds.from, -bufferMinutes),
      edge(bounds.to, bufferMinutes),
    ),
    now: clock,
    ...(await daysOff(query, businessId)),
    bufferMinutes,
    all,
  });
}
async function free(
  client: PoolClient,
  businessId: string,
  startsAt: string,
  endsAt: string,
  except?: string,
  /** An answer at the entry's own time: what the owner put beside it herself does not stop it. */
  besideJobs = false,
) {
  const row = (
    await client.query(
      "SELECT id FROM booking_entry WHERE business_id = $1 AND status IN ('requested','confirmed') AND starts_at < $3 AND ends_at > $2 AND ($4::uuid IS NULL OR id <> $4) AND NOT ($5::boolean AND parallel) LIMIT 1",
      [businessId, startsAt, endsAt, except ?? null, besideJobs],
    )
  ).rows[0];
  if (row) fail(409, "SLOT_UNAVAILABLE");
}
function future(startsAt: string, endsAt: string, clock: Date) {
  if (Date.parse(startsAt) <= clock.getTime() || Date.parse(endsAt) <= Date.parse(startsAt))
    fail(400, "INVALID_BOOKING_INPUT");
}
function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
async function replay(client: PoolClient, actorId: string, requestId: string, hash: string) {
  const old = (
    await client.query<{ fingerprint: string; entry_id: string }>(
      "SELECT fingerprint, entry_id FROM booking_create_commands WHERE actor_user_id = $1 AND request_id = $2",
      [actorId, requestId],
    )
  ).rows[0];
  if (!old) return null;
  if (old.fingerprint !== hash) fail(409, "IDEMPOTENCY_CONFLICT");
  return entryDto(await entry(client, old.entry_id));
}
async function command(
  client: PoolClient,
  actorId: string,
  requestId: string,
  hash: string,
  entryId: string,
) {
  await client.query(
    "INSERT INTO booking_create_commands (actor_user_id,request_id,fingerprint,entry_id) VALUES ($1,$2,$3,$4)",
    [actorId, requestId, hash, entryId],
  );
}
async function event(
  client: PoolClient,
  actorId: string,
  entryId: string,
  action: string,
  previousStatus: BookingStatus | null,
  nextStatus: BookingStatus,
  previousVersion: number,
  clock: Date,
) {
  await client.query(
    "INSERT INTO booking_entry_event (id,entry_id,actor_user_id,action,previous_status,next_status,previous_version,next_version,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [
      randomUUID(),
      entryId,
      actorId,
      action,
      previousStatus,
      nextStatus,
      previousVersion,
      previousVersion + 1,
      clock.toISOString(),
    ],
  );
}
type NewEntry = {
  kind: "customer" | "manual" | "block";
  customerId: string | null;
  service: BookingServiceOption | null;
  timezone: string;
  startsAt: string;
  endsAt: string;
  clientName: string | null;
  clientEmail: string | null;
  clientPhone: string | null;
  /** The chosen person as named and marked now; the entry keeps this copy. */
  staff?: BookingStaff | null;
  womenOnly?: boolean;
  addons?: RequestAddon[];
  note?: string | null;
  parallel?: boolean;
};
async function insert(
  client: PoolClient,
  actor: CurrentAuthUser,
  business: Business,
  value: NewEntry,
  clock: Date,
) {
  const id = randomUUID();
  const values = [
    id,
    business.id,
    business.owner_user_id,
    business.title,
    value.customerId,
    actor.id,
    value.kind,
    value.kind === "customer" ? "requested" : "confirmed",
    value.service?.id ?? null,
    value.service?.name ?? null,
    value.service?.durationMinutes ?? null,
    value.service?.priceMinor ?? 0,
    value.timezone,
    value.startsAt,
    value.endsAt,
    value.clientName,
    value.clientEmail,
    value.clientPhone,
    clock.toISOString(),
    value.staff?.id ?? null,
    value.staff?.name ?? null,
    value.staff ? value.staff.woman : null,
    value.womenOnly === true,
    JSON.stringify(value.addons ?? []),
    value.note ?? null,
    value.parallel === true,
  ];
  await client.query(
    "INSERT INTO booking_entry (id,business_id,business_owner_user_id,business_title,customer_user_id,created_by_user_id,kind,status,service_id,service_name,duration_minutes,price_minor,timezone,starts_at,ends_at,client_name,client_email,client_phone,created_at,updated_at,staff_id,staff_name,staff_woman,women_only,addons,note,parallel) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$19,$20,$21,$22,$23,$24,$25,$26)",
    values,
  );
  await event(
    client,
    actor.id,
    id,
    "create",
    null,
    value.kind === "customer" ? "requested" : "confirmed",
    0,
    clock,
  );
  return entryDto(await entry(client, id));
}
export function createBookingService({
  accounts,
  auth,
  pool,
  now = () => new Date(),
  notify,
}: {
  accounts: AccountService;
  auth: AuthService;
  pool: Pool;
  now?: () => Date;
  /** Told of each committed customer change, after the commit (src/server/booking-mail.ts). */
  notify?: BookingChangeNotifier;
}) {
  const actor = (headers: Headers): Promise<BookingIdentity> =>
    safe(async () => {
      const expectedAccountId = headers.get("X-AhiBizz-Account-ID");
      if (expectedAccountId !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(expectedAccountId))
        fail(400, "INVALID_BOOKING_INPUT");
      const identity = await accounts.read(headers);
      eligible(identity);
      const signed = await auth.api.getSession({
        headers,
        query: { disableCookieCache: true, disableRefresh: true },
      });
      if (
        !signed?.session ||
        signed.session.userId !== identity.id ||
        signed.user.id !== identity.id
      )
        fail(401, "AUTHENTICATION_REQUIRED");
      return {
        ...identity,
        session: signed.session,
        ...(expectedAccountId === null ? {} : { expectedAccountId }),
      };
    });
  const clock = () => {
    const value = now();
    if (!(value instanceof Date) || !Number.isFinite(value.getTime()))
      fail(503, "BOOKING_UNAVAILABLE");
    return new Date(value.getTime());
  };
  return {
    async publicConfig(businessId: string): Promise<PublicBookingConfiguration> {
      const id = uuid(businessId);
      return safe(async () => {
        await publicBusiness(pool, id);
        const config = await settings(pool, id),
          value = publicSettings(config),
          instant = clock();
        const off = value.enabled ? await daysOff(pool, id) : { breaks: [], closures: [] };
        const today = dateKey(instant, config.timezone);
        // The figure of the badge "Brz odgovor"; too few inquiries say nothing yet.
        const reply = (await readBusinessFigures(pool, instant, ["fast_reply"], id)).get(id);
        return {
          ...value,
          windows: value.enabled ? config.windows : [],
          manualConfirm: config.manualConfirm ?? true,
          bufferMinutes: config.bufferMinutes ?? 0,
          replyMinutes: reply && reply.inquiries >= 5 ? reply.medianMinutes : null,
          breaks: off.breaks,
          closures: off.closures.filter((closure) => closure.to >= today),
        };
      });
    },
    async slots(businessId: string, input: unknown) {
      const id = uuid(businessId),
        value = slotInput(input);
      return safe(async () => {
        await publicBusiness(pool, id);
        const config = await settings(pool, id);
        if (!publicSettings(config).enabled) fail(409, "BOOKING_DISABLED");
        // Without a service: the first active one in the owner's order ("Slobodno danas").
        const service = value.serviceId
          ? activeService(config, value.serviceId)
          : config.services.find((row) => row.active);
        if (!service) fail(404, "BOOKING_SERVICE_NOT_FOUND");
        const slots = await generatedSlots(
          pool,
          id,
          config,
          service,
          value.date,
          clock(),
          value.all,
        );
        return {
          timezone: config.timezone,
          date: value.date,
          serviceId: service.id,
          configurationVersion: config.version,
          slots: slots.map((slot) => ({ ...slot, serviceId: service.id })),
        };
      });
    },
    async readSettings(headers: Headers, businessId: string): Promise<BookingSettings> {
      const identity = await actor(headers),
        id = uuid(businessId);
      return transaction(pool, async (client) => {
        const ctx = await context(client, identity, id);
        owner(ctx.actor, ctx.business);
        return settings(client, id);
      });
    },
    async saveSettings(
      headers: Headers,
      businessId: string,
      input: unknown,
    ): Promise<BookingSettings> {
      const value = settingsInput(input),
        identity = await actor(headers),
        id = uuid(businessId);
      return transaction(pool, async (client) => {
        const ctx = await context(client, identity, id);
        owner(ctx.actor, ctx.business);
        const before = await settings(client, id),
          instant = clock();
        if (before.version !== value.expectedVersion || before.version >= 2147483647)
          fail(409, "VERSION_CONFLICT");
        if (
          before.timezone !== value.timezone &&
          (
            await client.query(
              "SELECT id FROM booking_entry WHERE business_id = $1 AND status IN ('requested','confirmed') AND ends_at > $2 LIMIT 1",
              [id, instant.toISOString()],
            )
          ).rows.length
        )
          fail(409, "BOOKING_TIMEZONE_IN_USE");
        const ids: string[] = [];
        for (const service of value.services) {
          const serviceId = service.id ?? randomUUID();
          if (
            service.id &&
            !(
              await client.query(
                "SELECT id FROM booking_service WHERE id = $1 AND business_id = $2",
                [service.id, id],
              )
            ).rows.length
          )
            fail(400, "INVALID_BOOKING_INPUT");
          if (service.photoSlots?.length) {
            const found = await client.query(
              "SELECT count(*)::int AS n FROM directory_business_image WHERE business_id=$1 AND kind='gallery' AND slot=ANY($2::int[])",
              [id, service.photoSlots],
            );
            if (found.rows[0]?.n !== service.photoSlots.length) fail(400, "INVALID_BOOKING_PHOTO");
          }
          // $8/$10 say whether the client sent a description / photos; otherwise the stored ones stay.
          const written = await client.query(
            "INSERT INTO booking_service (id,business_id,name,duration_minutes,price_minor,active,description,photo_slots) VALUES ($1,$2,$3,$4,$5,$6,$9,COALESCE($11::smallint[],'{}')) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,duration_minutes=EXCLUDED.duration_minutes,price_minor=EXCLUDED.price_minor,active=EXCLUDED.active,updated_at=$7,description=CASE WHEN $8 THEN EXCLUDED.description ELSE booking_service.description END,photo_slots=CASE WHEN $10 THEN EXCLUDED.photo_slots ELSE booking_service.photo_slots END WHERE booking_service.business_id=EXCLUDED.business_id",
            [
              serviceId,
              id,
              service.name,
              service.durationMinutes,
              service.priceMinor,
              service.active,
              instant.toISOString(),
              service.description !== undefined,
              service.description ?? null,
              service.photoSlots !== undefined,
              service.photoSlots ?? null,
            ],
          );
          if (written.rowCount !== 1) fail(409, "VERSION_CONFLICT");
          ids.push(serviceId);
        }
        await client.query(
          "UPDATE booking_service SET active=false,updated_at=$3 WHERE business_id=$1 AND NOT (id=ANY($2::uuid[]))",
          [id, ids, instant.toISOString()],
        );
        if (value.staff) {
          const people: string[] = [];
          for (const [position, person] of value.staff.entries()) {
            const staffId = person.id ?? randomUUID();
            // A known id must be a person of this business who was not removed.
            if (
              person.id &&
              !(
                await client.query(
                  "SELECT id FROM booking_staff WHERE id = $1 AND business_id = $2",
                  [person.id, id],
                )
              ).rows.length
            )
              fail(400, "INVALID_BOOKING_INPUT");
            const written = await client.query(
              "INSERT INTO booking_staff (id,business_id,name,title,woman,position,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$7) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,title=EXCLUDED.title,woman=EXCLUDED.woman,position=EXCLUDED.position,updated_at=EXCLUDED.updated_at WHERE booking_staff.business_id=EXCLUDED.business_id",
              [
                staffId,
                id,
                person.name,
                person.title,
                person.woman,
                position,
                instant.toISOString(),
              ],
            );
            if (written.rowCount !== 1) fail(409, "VERSION_CONFLICT");
            people.push(staffId);
          }
          // Whoever is no longer on the list is deleted: nothing reads an unlisted person, and
          // her name is a third person's data.
          await client.query(
            "DELETE FROM booking_staff WHERE business_id=$1 AND NOT (id=ANY($2::uuid[]))",
            [id, people],
          );
        }
        const saved = await client.query(
          // $8/$9 are null when the client did not send them: the stored choice (or the default) stays.
          "INSERT INTO booking_settings (business_id,enabled,timezone,windows,service_ids,version,updated_at,manual_confirm,buffer_minutes) VALUES ($1,$2,$3,$4,$5,1,$6,COALESCE($8::boolean,true),COALESCE($9::smallint,0)) ON CONFLICT (business_id) DO UPDATE SET enabled=EXCLUDED.enabled,timezone=EXCLUDED.timezone,windows=EXCLUDED.windows,service_ids=EXCLUDED.service_ids,version=booking_settings.version+1,updated_at=EXCLUDED.updated_at,manual_confirm=COALESCE($8::boolean,booking_settings.manual_confirm),buffer_minutes=COALESCE($9::smallint,booking_settings.buffer_minutes) WHERE booking_settings.version=$7",
          [
            id,
            value.enabled,
            value.timezone,
            JSON.stringify(value.windows),
            ids,
            instant.toISOString(),
            value.expectedVersion,
            value.manualConfirm ?? null,
            value.bufferMinutes ?? null,
          ],
        );
        if (saved.rowCount !== 1) fail(409, "VERSION_CONFLICT");
        return settings(client, id);
      });
    },
    async calendar(headers: Headers, businessId: string, input: unknown) {
      const identity = await actor(headers),
        id = uuid(businessId),
        value = rangeInput(input);
      return transaction(pool, async (client) => {
        const ctx = await context(client, identity, id);
        owner(ctx.actor, ctx.business);
        const rows = (
          await client.query<EntryRow>(
            `WITH visits AS (${calendarVisits})
             SELECT ${calendarColumns} FROM booking_entry e LEFT JOIN visits v ON v.id=e.id
             WHERE e.business_id=$1 AND e.starts_at<$3 AND e.ends_at>$2 ORDER BY e.starts_at,e.id LIMIT 5001`,
            [id, value.from, value.to],
          )
        ).rows;
        if (rows.length > 5000) fail(503, "BOOKING_CAPACITY_EXCEEDED");
        return {
          entries: rows.map(entryDto),
        };
      });
    },
    async listMine(headers: Headers, input: unknown = {}) {
      const identity = await actor(headers),
        { page, view } = mineInput(input);
      return transaction(pool, async (client) => {
        const { actor: currentActor } = await authority(client, identity);
        const asOf = clock().toISOString();
        const active = "e.status IN ('requested','confirmed') AND e.ends_at > $3::timestamptz";
        const filter =
          view === "upcoming" ? `AND (${active})` : view === "history" ? `AND NOT (${active})` : "";
        const order =
          view === "upcoming" ? "e.starts_at ASC,e.id ASC" : "e.starts_at DESC,e.id DESC";
        const rows = (
          await client.query<EntryRow>(
            `SELECT ${entryColumns} FROM booking_entry e WHERE e.customer_user_id=$1 ${filter} ORDER BY ${order} LIMIT 21 OFFSET $2`,
            view ? [currentActor.id, (page - 1) * 20, asOf] : [currentActor.id, (page - 1) * 20],
          )
        ).rows;
        return {
          entries: rows.slice(0, 20).map(entryDto),
          page,
          hasMore: rows.length > 20,
          ...(view ? { view, asOf } : {}),
        };
      });
    },
    async createRequest(
      headers: Headers,
      businessId: string,
      input: unknown,
      requestId: string,
    ): Promise<BookingEntry> {
      const value = requestInput(input),
        id = uuid(businessId),
        key = uuid(requestId),
        hash = fingerprint(["customer", id, value]),
        identity = await actor(headers);
      const fresh: BookingChange[] = [];
      const created = await transaction(pool, async (client) => {
        const ctx = await context(client, identity, id);
        const old = await replay(client, identity.id, key, hash);
        if (old) return old;
        visible(ctx.business, ctx.businessOwner);
        if (ctx.actor.id === ctx.business.owner_user_id) fail(403, "SELF_BOOKING_NOT_ALLOWED");
        await admitRequest(client, ctx.actor.id, id, ctx.business.owner_user_id, clock());
        const config = await settings(client, id);
        if (config.version !== value.configurationVersion)
          fail(409, "BOOKING_CONFIGURATION_CHANGED");
        if (!publicSettings(config).enabled) fail(409, "BOOKING_DISABLED");
        const service = activeService(config, value.serviceId),
          instant = clock();
        // The business row is locked, so the staff list cannot change under this request.
        const staff =
          value.staffId === undefined
            ? null
            : (config.staff?.find((person) => person.id === value.staffId) ?? null);
        if (value.staffId !== undefined && !staff) fail(409, "BOOKING_STAFF_UNAVAILABLE");
        if (value.womenOnly && !staff?.woman) fail(409, "BOOKING_STAFF_REQUIRED");
        const date = dateKey(new Date(value.startsAt), config.timezone);
        const slots = await generatedSlots(client, id, config, service, date, instant);
        const selected = slots.find((slot) => slot.startsAt === value.startsAt);
        if (!selected) fail(409, "SLOT_UNAVAILABLE");
        await free(client, id, selected.startsAt, selected.endsAt);
        const addons = await chosenAddons(
          client,
          id,
          service.id,
          value.addons,
          selected.startsAt,
          selected.endsAt,
        );
        let result = await insert(
          client,
          ctx.actor,
          ctx.business,
          {
            kind: "customer",
            customerId: ctx.actor.id,
            service,
            timezone: config.timezone,
            ...selected,
            clientName: ctx.actor.name,
            clientEmail: ctx.actor.email,
            clientPhone: null,
            staff,
            womenOnly: value.womenOnly === true,
            addons,
            note: value.note ?? null,
          },
          instant,
        );
        fresh.push({ category: "service", bookingId: result.id, version: 1, previousStatus: null });
        // Without "Potvrđujem sama" the free slot is confirmed at once, in the owner's name: the
        // owner is told of the request and the member of the confirmation, as after an approval.
        if (config.manualConfirm === false) {
          await client.query(
            "UPDATE booking_entry SET status='confirmed',version=2,updated_at=$1 WHERE id=$2 AND version=1",
            [instant.toISOString(), result.id],
          );
          await event(
            client,
            ctx.business.owner_user_id,
            result.id,
            "approve",
            "requested",
            "confirmed",
            1,
            instant,
          );
          result = entryDto(await entry(client, result.id));
          fresh.push({
            category: "service",
            bookingId: result.id,
            version: 2,
            previousStatus: "requested",
          });
        }
        await command(client, ctx.actor.id, key, hash, result.id);
        return result;
      });
      // Confirmed at once: the card goes into her conversation with the business too.
      if (fresh.length === 2) await confirmedCard(pool, created.id);
      for (const change of fresh) announceBookingChange(notify, change);
      return created;
    },
    async createManual(
      headers: Headers,
      businessId: string,
      input: unknown,
      requestId: string,
    ): Promise<BookingEntry> {
      const value = manualInput(input),
        id = uuid(businessId),
        key = uuid(requestId),
        hash = fingerprint(["manual", id, value]),
        identity = await actor(headers);
      return transaction(pool, async (client) => {
        const ctx = await context(client, identity, id);
        owner(ctx.actor, ctx.business);
        const old = await replay(client, identity.id, key, hash);
        if (old) return old;
        const config = await settings(client, id),
          instant = clock();
        if (config.version !== value.configurationVersion)
          fail(409, "BOOKING_CONFIGURATION_CHANGED");
        const service =
          value.kind === "manual"
            ? // One she keeps only for her own calendar counts too: it is not offered to customers.
              config.services.find((row) => row.id === value.serviceId)
            : null;
        if (service === undefined) fail(404, "BOOKING_SERVICE_NOT_FOUND");
        // The owner may stretch or shorten the service for this one job.
        const endsAt =
          value.endsAt ??
          (service
            ? new Date(Date.parse(value.startsAt) + service.durationMinutes * 60000).toISOString()
            : null);
        if (!endsAt) fail(400, "INVALID_BOOKING_INPUT");
        future(value.startsAt, endsAt, instant);
        const minutes = (Date.parse(endsAt) - Date.parse(value.startsAt)) / 60000;
        if (minutes > longestJob || (service && !Number.isInteger(minutes)))
          fail(400, "INVALID_BOOKING_INPUT");
        if (!value.parallel) await free(client, id, value.startsAt, endsAt);
        const result = await insert(
          client,
          ctx.actor,
          ctx.business,
          {
            kind: value.kind,
            customerId: null,
            service: service && { ...service, durationMinutes: minutes },
            timezone: config.timezone,
            startsAt: value.startsAt,
            endsAt,
            clientName: value.clientName,
            clientEmail: null,
            clientPhone: value.clientPhone,
            note: value.note ?? null,
            parallel: value.parallel,
          },
          instant,
        );
        await command(client, ctx.actor.id, key, hash, result.id);
        return result;
      });
    },
    async transition(headers: Headers, entryId: string, input: unknown): Promise<BookingEntry> {
      const value = transitionInput(input),
        id = uuid(entryId),
        identity = await actor(headers);
      let fresh: BookingChange | null = null;
      const transitioned = await transaction(pool, async (client) => {
        const hint = await entry(client, id);
        const ctx = await context(
          client,
          identity,
          hint.businessId,
          hint.customerId ? [hint.customerId] : [],
        );
        const before = await entry(client, id, true);
        const manages = ctx.actor.role === "owner" || ctx.actor.id === ctx.business.owner_user_id;
        const customer = before.kind === "customer" && before.customerId === ctx.actor.id;
        if (!manages && !customer) fail(404, "BOOKING_NOT_FOUND");
        if (before.version !== value.expectedVersion || before.version >= 2147483647)
          fail(409, "VERSION_CONFLICT");
        const instant = clock();
        const length = before.endsAt.getTime() - before.startsAt.getTime();
        let status: BookingStatus = before.status,
          startsAt = before.startsAt,
          endsAt = before.endsAt,
          // Every action but "propose" leaves the entry without a proposal.
          proposal: { startsAt: Date; endsAt: Date } | null = null;
        if (value.action === "reschedule" || value.action === "propose") {
          const moved = new Date(value.startsAt as string),
            until = new Date(moved.getTime() + length);
          const allowed =
            value.action === "reschedule"
              ? before.status === "confirmed"
              : before.status === "requested" && before.kind === "customer";
          if (!manages || !allowed) fail(409, "INVALID_BOOKING_TRANSITION");
          if (moved.getTime() <= instant.getTime() || moved.getTime() === before.startsAt.getTime())
            fail(400, "INVALID_BOOKING_INPUT");
          if (!before.parallel)
            await free(
              client,
              before.businessId,
              moved.toISOString(),
              until.toISOString(),
              before.id,
            );
          if (value.action === "reschedule") {
            startsAt = moved;
            endsAt = until;
          } else proposal = { startsAt: moved, endsAt: until };
        } else if (value.action === "accept") {
          if (
            !customer ||
            before.status !== "requested" ||
            !before.proposedStartsAt ||
            !before.proposedEndsAt
          )
            fail(409, "INVALID_BOOKING_TRANSITION");
          try {
            if (before.proposedStartsAt.getTime() <= instant.getTime())
              fail(409, "SLOT_UNAVAILABLE");
            await free(
              client,
              before.businessId,
              before.proposedStartsAt.toISOString(),
              before.proposedEndsAt.toISOString(),
              before.id,
            );
          } catch (error) {
            if (!(error instanceof BookingAccessError) || error.code !== "SLOT_UNAVAILABLE")
              throw error;
            // The offered time is gone: the proposal is withdrawn and that is committed, the
            // request waits on at its own time. The version stays, so she can cancel at once.
            await client.query(
              "UPDATE booking_entry SET proposed_starts_at=NULL,proposed_ends_at=NULL,updated_at=$1 WHERE id=$2",
              [instant.toISOString(), id],
            );
            return null;
          }
          status = "confirmed";
          startsAt = before.proposedStartsAt;
          endsAt = before.proposedEndsAt;
        } else if (value.action === "approve") {
          if (
            !manages ||
            before.status !== "requested" ||
            before.startsAt.getTime() <= instant.getTime()
          )
            fail(409, "INVALID_BOOKING_TRANSITION");
          status = "confirmed";
          await free(
            client,
            before.businessId,
            before.startsAt.toISOString(),
            before.endsAt.toISOString(),
            before.id,
            true,
          );
        } else if (value.action === "decline") {
          if (!manages || before.status !== "requested") fail(409, "INVALID_BOOKING_TRANSITION");
          status = "declined";
        } else if (value.action === "cancel") {
          if (
            !["requested", "confirmed"].includes(before.status) ||
            (!manages && before.startsAt.getTime() <= instant.getTime())
          )
            fail(409, "INVALID_BOOKING_TRANSITION");
          status = "cancelled";
        } else {
          if (
            !manages ||
            before.status !== "confirmed" ||
            before.kind === "block" ||
            before.endsAt.getTime() > instant.getTime()
          )
            fail(409, "INVALID_BOOKING_TRANSITION");
          status = "completed";
        }
        const changed = await client.query(
          "UPDATE booking_entry SET status=$1,version=version+1,updated_at=$2,starts_at=$5,ends_at=$6,proposed_starts_at=$7,proposed_ends_at=$8 WHERE id=$3 AND version=$4",
          [
            status,
            instant.toISOString(),
            id,
            before.version,
            startsAt.toISOString(),
            endsAt.toISOString(),
            proposal?.startsAt.toISOString() ?? null,
            proposal?.endsAt.toISOString() ?? null,
          ],
        );
        if (changed.rowCount !== 1) fail(409, "VERSION_CONFLICT");
        await event(
          client,
          ctx.actor.id,
          id,
          value.action,
          before.status,
          status,
          before.version,
          instant,
        );
        fresh = {
          category: "service",
          bookingId: id,
          version: before.version + 1,
          previousStatus: before.status,
        };
        return entryDto(await entry(client, id));
      });
      if (!transitioned) fail(409, "SLOT_UNAVAILABLE");
      if (value.action === "approve" || value.action === "accept")
        await confirmedCard(pool, transitioned.id);
      announceBookingChange(notify, fresh);
      return transitioned;
    },
  };
}

/**
 * "Termin potvrđen" in the member's conversation with the business, after the confirmation is
 * committed. The appointment stands whether or not the card could be written.
 */
async function confirmedCard(pool: Pool, entryId: string) {
  try {
    await writeBookingMessage(pool, entryId);
  } catch {
    console.error("Booking message could not be written.");
  }
}

export type BookingService = ReturnType<typeof createBookingService>;
let service: BookingService | undefined;
export function getBookingService(): BookingService | null {
  if (service) return service;
  const accounts = getAccountService(),
    auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!accounts || !auth || !pool) return null;
  service = createBookingService({ accounts, auth, pool, notify: bookingMailNotifier(pool) });
  return service;
}
