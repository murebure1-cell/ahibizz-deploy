// Fills the trial app's own empty database once with the invented world of proba-data.mjs and
// the supplements of proba-dodaci.mjs (docs/handover/PROBA.md). scripts/start.mjs runs it after
// the migrations, only while AHIBIZZ_PROBA=1. It refuses on the live app's address, without the
// accounts' password and on a database that already holds accounts; it never deletes anything; a
// database it has filled is left as it is, apart from the seeded Reels, which it sets back to
// "now" (a Reel lasts a day), and from a supplement its mark does not name yet: that one is added
// once, beside whatever was done in the trial since, and never over it.
// With --guard it only looks, before the migrations: a trial start stops there when the database
// holds accounts the seed did not make, so the trial can never migrate the live app's database.
// The password comes from AHIBIZZ_PROBA_PASSWORD and is never printed or stored in the clear.
import { createHash, randomBytes, scrypt } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as world from "./proba-data.mjs";
import { dodaci } from "./proba-dodaci.mjs";
import { probaMode, probaRefusalText, probaSeedRefusal } from "./proba-mode.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultDirectory = path.join(here, "../db/proba");
const taxonomyFile = path.join(here, "../db/migrations/0076_category_taxonomy.sql");

/** The row in platform_settings that says this database was filled by the seed. */
export const probaMarkerKey = "proba.seed";
/** Community rules the seeded members have accepted; tests/proba.test.ts keeps it current. */
export const probaRulesVersion = "2026-11-30";
/** As src/lib/reels.ts: a Reel's video is kept in parts of this size. */
const reelPartBytes = 768 * 1024;
const zone = "Europe/Sarajevo";

const digest = (text) => createHash("md5").update(`ahibizz-proba:${text}`).digest("hex");
/** The same UUID for the same text at every run, so a seeded row can be found again. */
export function probaUuid(text) {
  const h = digest(text);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
/** The id of a seeded account: 32 letters and digits, as the app's own account ids are. */
export function probaAccountId(key) {
  return `proba${key}${digest(`nalog:${key}`)}`.slice(0, 32);
}

/** A password hash in the form the app's sign-in verifies (scrypt, "salt:key" in hex). */
export function hashProbaPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize("NFKC"),
      salt,
      64,
      { N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2 },
      (error, key) => (error ? reject(error) : resolve(`${salt}:${key.toString("hex")}`)),
    );
  });
}

function dayFromToday(offset, now) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day;
}
/** A day counted from today on Sarajevo's clock; a Sunday moves one day away from today. */
export function probaDay(offset, now = new Date()) {
  const day = dayFromToday(offset, now);
  if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + (offset < 0 ? -1 : 1));
  return day.toISOString().slice(0, 10);
}
/** The same count for a stay or a rental, where a Sunday is a day like any other. */
export function probaDate(offset, now = new Date()) {
  return dayFromToday(offset, now).toISOString().slice(0, 10);
}

/** A row the trial already holds in its own way, or whose place is gone: left out, not forced. */
const held = (what) => Object.assign(new Error(`proba_held:${what}`), { code: "23000" });

/**
 * What the seeders work with. `base` says the database is new and gets the whole world;
 * `pending` are the supplements to add now. Accounts and businesses of every supplement are
 * known by their key, whether it is added now or was added before.
 */
function context(client, directory, { base = true, pending = dodaci } = {}) {
  let popis;
  const files = new Map();
  const accounts = Object.assign(
    {},
    world.accounts,
    ...dodaci.map((dodatak) => dodatak.accounts ?? {}),
  );
  const businesses = [
    ...world.businesses,
    ...dodaci.flatMap((dodatak) => dodatak.businesses ?? []),
  ];
  const staff = new Map(
    dodaci.flatMap((dodatak) =>
      (dodatak.staff ?? []).flatMap(([business, people]) =>
        people.map(([name, title, woman], position) => [
          `${business}:${name}`,
          { id: probaUuid(`osoblje:${business}:${name}`), name, title, woman, position },
        ]),
      ),
    ),
  );
  return {
    base,
    pending,
    accounts,
    businesses,
    /** Rows of a supplement left out because the trial already had its own in their place. */
    skipped: 0,
    /** A seeded value that is no longer there to change: a mistake on a new database. */
    leftOut(what) {
      if (base) throw new Error(`proba_missing:${what}`);
      this.skipped++;
    },
    q: (text, values) => client.query(text, values),
    account: (key) => {
      if (!Object.hasOwn(accounts, key)) throw new Error(`proba_account_unknown:${key}`);
      return probaAccountId(key);
    },
    business: (key) => {
      const found = businesses.find((business) => business.key === key);
      if (!found) throw new Error(`proba_business_unknown:${key}`);
      return found;
    },
    staff: (business, name) => {
      const found = staff.get(`${business}:${name}`);
      if (!found) throw new Error(`proba_staff_unknown:${business}:${name}`);
      return found;
    },
    /**
     * One row of the world with what belongs to it. A new database takes every one or the seed
     * fails as a whole. A database the trial has been used on may hold something of its own in
     * the row's place (a review by the same member, an appointment at the same hour): there the
     * row is left out and the rest goes on. Only a broken rule of the database counts as that.
     */
    async step(work) {
      if (base) {
        await work();
        return true;
      }
      await client.query("SAVEPOINT proba_dodatak");
      try {
        await work();
      } catch (error) {
        if (typeof error?.code !== "string" || !error.code.startsWith("23")) throw error;
        await client.query("ROLLBACK TO SAVEPOINT proba_dodatak");
        this.skipped++;
        return false;
      }
      await client.query("RELEASE SAVEPOINT proba_dodatak");
      return true;
    },
    businessId: (key) => probaUuid(`djelatnost:${key}`),
    async file(folder, name) {
      const location = path.join(directory, folder, name);
      if (!files.has(location)) files.set(location, await readFile(location));
      return files.get(location);
    },
    /** A photo with its size, as db/proba/foto/popis.json lists it. */
    async photo(name) {
      popis ??= JSON.parse((await this.file("foto", "popis.json")).toString("utf8"));
      const size = popis[name];
      if (!size) throw new Error(`proba_photo_unknown:${name}`);
      return { bytes: await this.file("foto", `${name}.webp`), width: size[0], height: size[1] };
    },
  };
}

async function insertAccount(ctx, key, account, password) {
  const state = account.state ?? "active";
  const administration = state === "administration";
  await ctx.q(
    `INSERT INTO auth_user (id, name, email, "emailVerified", role, approval, account_kind,
       profile_verified, verification_version, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
       now() - make_interval(days => $10), now() - make_interval(days => $10))`,
    [
      ctx.account(key),
      account.name,
      account.email,
      state !== "unverified",
      administration ? "owner" : "member",
      state === "pending" ? "pending" : state === "suspended" ? "suspended" : "approved",
      administration ? "administration" : "personal",
      key === "emina",
      key === "emina" ? 1 : 0,
      account.days ?? 80,
    ],
  );
  if (account.password !== false)
    await ctx.q(
      `INSERT INTO auth_account (id, "accountId", "providerId", "userId", password)
       VALUES ($1, $2, 'credential', $2, $3)`,
      [
        `${ctx.account(key)}lozinka`.slice(0, 40),
        ctx.account(key),
        await hashProbaPassword(password),
      ],
    );
  if (["active", "administration", "suspended"].includes(state) && account.password !== false)
    await ctx.q(
      "INSERT INTO community_rules_acceptance (account_id, rules_version) VALUES ($1, $2)",
      [ctx.account(key), probaRulesVersion],
    );
}

async function insertPackage(ctx, key, account) {
  await ctx.q("INSERT INTO account_package (user_id, package, version) VALUES ($1, $2, 1)", [
    ctx.account(key),
    account.package,
  ]);
  await ctx.q(
    `INSERT INTO account_package_decision (user_id, result_version, previous_package, package,
       actor_user_id, reason)
     VALUES ($1, 1, 'basic', $2, $3, 'Članarina dodijeljena za probu.')`,
    [ctx.account(key), account.package, ctx.account("admin")],
  );
}

/** The accounts of the base on a new database, and those of every supplement added now. */
async function seedAccounts(ctx, password) {
  if (ctx.base)
    for (const [key, account] of Object.entries(world.accounts))
      await insertAccount(ctx, key, account, password);
  for (const dodatak of ctx.pending)
    for (const [key, account] of Object.entries(dodatak.accounts ?? {}))
      await ctx.step(async () => {
        await insertAccount(ctx, key, account, password);
        if (account.package) await insertPackage(ctx, key, account);
      });
  if (!ctx.base) return;
  const admin = ctx.account("admin");
  await ctx.q(
    `INSERT INTO auth_account_audit (id, actor_user_id, target_user_id, action,
       previous_approval, next_approval, previous_role, next_role)
     VALUES ($1, $2, $2, 'bootstrap-owner', 'approved', 'approved', 'member', 'owner')`,
    [probaUuid("revizija:admin"), admin],
  );
  // The administration verified one person; a membership, credits or a placement never do.
  await ctx.q(
    `INSERT INTO profile_verification_decision (kind, target_id, result_version, verified,
       actor_user_id, reason)
     VALUES ('person', $1, 1, true, $2, 'Administracija je provjerila identitet (proba).')`,
    [ctx.account("emina"), admin],
  );
  const suspended = ctx.account("suspendovan");
  await ctx.q(
    `INSERT INTO auth_account_audit (id, actor_user_id, target_user_id, action,
       previous_approval, next_approval, previous_role, next_role, created_at)
     VALUES ($1, $2, $3, 'approval', 'approved', 'suspended', 'member', 'member',
       now() - interval '4 days')`,
    [probaUuid("revizija:suspendovan"), admin, suspended],
  );
  await ctx.q(
    `INSERT INTO account_suspension (id, request_id, user_id, reason, suspended_by, created_at)
     VALUES ($1, $2, $3, $4, $5, now() - interval '4 days')`,
    [
      probaUuid("suspenzija:nalog"),
      probaUuid("suspenzija:nalog:zahtjev"),
      suspended,
      world.suspensionReason,
      admin,
    ],
  );
  for (const [key, account] of Object.entries(world.accounts))
    if (account.package) await insertPackage(ctx, key, account);
  for (const [key, city, bio, work] of world.profiles)
    await ctx.q(
      `INSERT INTO personal_profile (user_id, city, country_code, bio, work_status, version, is_public)
       VALUES ($1, $2, 'BA', $3, $4, 1, true)`,
      [ctx.account(key), city, bio, work],
    );
  await ctx.q("INSERT INTO inspector (user_id, marked_by) VALUES ($1, $2)", [
    ctx.account("inspektor"),
    admin,
  ]);
  await ctx.q("INSERT INTO inspector_area (user_id, area) SELECT $1, unnest($2::text[])", [
    ctx.account("inspektor"),
    world.inspectorAreas,
  ]);
}

/** The categories the live database has from before 0076, then 0076 again to fill them in. */
async function seedCategories(ctx) {
  for (const [slug, name] of world.liveMainCategories)
    await ctx.q(
      "INSERT INTO directory_category (id, name, slug) VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING",
      [probaUuid(`kategorija:${slug}`), name, slug],
    );
  for (const [parent, tail, name] of world.liveSubcategories) {
    const slug = `${parent}-${tail}`;
    await ctx.q(
      `INSERT INTO directory_category (id, name, slug, parent_id)
       SELECT $1, $2, $3, id FROM directory_category WHERE slug = $4 AND parent_id IS NULL
       ON CONFLICT (slug) DO NOTHING`,
      [probaUuid(`kategorija:${slug}`), name, slug, parent],
    );
  }
  await ctx.q("UPDATE directory_category SET vehicle_rental = true WHERE slug = $1", [
    world.vehicleRentalSlug,
  ]);
  // The migration says of itself that it can run again: it now finds the main categories above.
  await ctx.q(await readFile(taxonomyFile, "utf8"));
  return categoryPlacement(ctx);
}

/** Where a business of a category slug goes: its main category and, if it has one, subcategory. */
async function categoryPlacement(ctx) {
  const { rows } = await ctx.q("SELECT id, slug, parent_id FROM directory_category");
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  return (slug) => {
    const row = bySlug.get(slug);
    if (!row) throw new Error(`proba_category_unknown:${slug}`);
    return row.parent_id
      ? { category: row.parent_id, subcategory: row.id }
      : { category: row.id, subcategory: null };
  };
}

/** A photo of a business; the database wants it at the version the business has. */
async function insertImage(ctx, id, kind, slot, name) {
  const photo = await ctx.photo(name);
  const { rows } = await ctx.q(
    `INSERT INTO directory_business_image (business_id, kind, slot, bytes, mime, width, height, version)
     SELECT b.id, $2::text, $3::int, $4::bytea, 'image/webp', $5::int, $6::int, b.version
     FROM directory_business b WHERE b.id = $1 AND b.deleted_at IS NULL
     RETURNING slot`,
    [id, kind, slot, photo.bytes, photo.width, photo.height],
  );
  if (!rows.length) throw held(`slika:${name}`);
}

async function insertBusiness(ctx, placement, business) {
  const admin = ctx.account("admin");
  const id = ctx.businessId(business.key);
  const status = business.status ?? "published";
  const { category, subcategory } = placement(business.category);
  const point = business.noPoint || business.lat === undefined;
  await ctx.q(
    `INSERT INTO directory_business (id, owner_user_id, title, category_id, subcategory_id,
       description, contact_email, contact_phone, address_line, city, country_code, latitude,
       longitude, status, version, women_only_service, is_verified, verification_version,
       editorial_revision, created_at, updated_at, published_at, archived_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'BA', $11, $12, $13, 2, $14, $15, $16,
       $17::jsonb, now() - make_interval(days => $18),
       now() - make_interval(hours => $19),
       CASE WHEN $13 IN ('published', 'archived') THEN now() - make_interval(days => $18) END,
       CASE WHEN $13 = 'archived' THEN now() - interval '10 days' END)`,
    [
      id,
      ctx.account(business.owner),
      business.title,
      category,
      subcategory,
      business.description,
      `${business.key}@proba.test`,
      business.phone,
      business.address,
      business.city,
      point ? null : business.lat,
      point ? null : business.lng,
      status,
      Boolean(business.womenOnly),
      Boolean(business.verified),
      business.verified ? 1 : 0,
      business.revision ? JSON.stringify({ fields: business.revision }) : null,
      business.days,
      business.revision || business.proposal ? 3 : status === "pending" ? 20 : business.days * 24,
    ],
  );
  await ctx.q(
    `INSERT INTO directory_business_details (business_id, timezone, hours, amenities, business_version)
     VALUES ($1, $2, $3::jsonb, $4, 2)`,
    [id, zone, JSON.stringify(business.hours), business.amenities],
  );
  if (business.verified)
    await ctx.q(
      `INSERT INTO profile_verification_decision (kind, target_id, result_version, verified,
         actor_user_id, reason)
       VALUES ('business', $1, 1, true, $2, 'Administracija je provjerila podatke djelatnosti (proba).')`,
      [id, admin],
    );
  if (business.logo) await insertImage(ctx, id, "logo", 0, business.logo);
  if (business.cover) await insertImage(ctx, id, "cover", 0, business.cover);
  for (const [index, name] of (business.gallery ?? []).entries())
    await insertImage(ctx, id, "gallery", index + 1, name);
  if (business.proposal) {
    const photo = await ctx.photo(business.proposal.photo);
    await ctx.q(
      `INSERT INTO directory_business_image_proposal (business_id, kind, slot, bytes, mime,
         width, height, version)
       VALUES ($1, 'gallery', $2, $3, 'image/webp', $4, $5, 2)`,
      [id, business.proposal.slot, photo.bytes, photo.width, photo.height],
    );
  }
  if (business.services) {
    const serviceIds = business.services.map((_, index) =>
      probaUuid(`usluga:${business.key}:${index}`),
    );
    for (const [index, [name, minutes, price]] of business.services.entries())
      await ctx.q(
        `INSERT INTO booking_service (id, business_id, name, duration_minutes, price_minor)
         VALUES ($1, $2, $3, $4, $5)`,
        [serviceIds[index], id, name, minutes, price * 100],
      );
    const windows = business.hours.flatMap((day) =>
      day.windows.map((window) => ({ weekday: day.weekday, ...window })),
    );
    await ctx.q(
      `INSERT INTO booking_settings (business_id, enabled, timezone, windows, service_ids, version)
       VALUES ($1, true, $2, $3::jsonb, $4, 1)`,
      [id, zone, JSON.stringify(windows), serviceIds],
    );
  }
}

async function seedBusinesses(ctx, placement) {
  const admin = ctx.account("admin");
  for (const business of world.businesses) await insertBusiness(ctx, placement, business);
  await ctx.q(
    `INSERT INTO business_menu (business_id, items, meat, updated_by)
     VALUES ($1, $2::jsonb, $3::jsonb, $4)`,
    [
      ctx.businessId(world.menu.business),
      JSON.stringify(world.menu.items),
      JSON.stringify(world.menu.meat),
      ctx.account(ctx.business(world.menu.business).owner),
    ],
  );
  // The pre-registered person: the administration brought the account and the business in.
  const imported = ctx.account("pretprijava");
  await ctx.q(
    `INSERT INTO preregistration_account (user_id, imported_at, imported_by, account_created,
       notify, notice_id, approved_at)
     VALUES ($1, now() - interval '6 days', $2, true, true, $3, now() - interval '6 days')`,
    [imported, admin, probaUuid("pretprijava:obavijest")],
  );
  await ctx.q(
    `INSERT INTO preregistration_record (source_id, user_id, business_id, business_created,
       imported_at, published)
     VALUES ($1, $2, $3, true, now() - interval '6 days', true)`,
    [probaUuid("pretprijava:zapis"), imported, ctx.businessId("hrast")],
  );
  for (const [position, key] of world.featured.entries())
    await ctx.q(
      "INSERT INTO home_featured (business_id, position, chosen_by) VALUES ($1, $2, $3)",
      [ctx.businessId(key), position, admin],
    );
}

async function seedReviews(ctx) {
  const reviewId = (business, author) => probaUuid(`recenzija:${business}:${author}`);
  for (const [index, [business, author, rating, body]] of world.reviews.entries())
    await ctx.q(
      `INSERT INTO business_review (id, business_id, author_user_id, rating, body, version,
         created_at, updated_at, visit_date)
       VALUES ($1, $2, $3, $4, $5, 1, now() - make_interval(days => $6),
         now() - make_interval(days => $6), (now() - make_interval(days => $6 + 1))::date)`,
      [
        reviewId(business, author),
        ctx.businessId(business),
        ctx.account(author),
        rating,
        body,
        3 + index * 2,
      ],
    );
  const { business, author, reason, explanation, proof } = world.reviewReport;
  await ctx.q(
    `INSERT INTO business_review_report (id, request_id, review_id, business_id,
       reporter_user_id, reason, explanation, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now() - interval '6 hours')`,
    [
      probaUuid("prijava-recenzije"),
      probaUuid("prijava-recenzije:zahtjev"),
      reviewId(business, author),
      ctx.businessId(business),
      ctx.account(ctx.business(business).owner),
      reason,
      explanation,
    ],
  );
  const photo = await ctx.photo(proof);
  await ctx.q(
    `INSERT INTO business_review_proof (review_id, bytes, mime, width, height, uploaded_at)
     VALUES ($1, $2, 'image/webp', $3, $4, now() - interval '2 hours')`,
    [reviewId(business, author), photo.bytes, photo.width, photo.height],
  );
}

/**
 * Appointments with their events; the database's own triggers write the notifications. The
 * base's appointments are `termin:<index>`; a supplement's carry its key in `prefix`.
 */
async function seedBookings(ctx, bookings = world.bookings, prefix = "termin") {
  for (const [index, booking] of bookings.entries())
    await ctx.step(() => insertBooking(ctx, booking, `${prefix}:${index}`, index));
}

async function insertBooking(ctx, booking, name, index) {
  const business = ctx.business(booking.business);
  const serviceIndex = business.services.findIndex(([service]) => service === booking.service);
  if (serviceIndex < 0) throw new Error(`proba_service_unknown:${booking.service}`);
  const [serviceName, minutes, price] = business.services[serviceIndex];
  const id = probaUuid(name);
  const owner = ctx.account(business.owner);
  const customer = ctx.account(booking.customer);
  const staff = booking.staff ? ctx.staff(booking.business, booking.staff) : null;
  const local = `${probaDay(booking.day)} ${String(booking.hour).padStart(2, "0")}:${String(booking.minute ?? 0).padStart(2, "0")}:00`;
  const waiting = booking.steps.at(-1)[1] === "requested";
  const { rows } = await ctx.q(
    `INSERT INTO booking_entry (id, business_id, business_owner_user_id, business_title,
       customer_user_id, created_by_user_id, kind, status, service_id, service_name,
       duration_minutes, price_minor, timezone, starts_at, ends_at, client_name, client_email,
       version, created_at, updated_at, staff_id, staff_name, staff_woman, women_only)
     SELECT $1, $2, $3, $4, $5, $5, 'customer', $6, $7, $8, $9::int, $10, $11, at.starts,
       at.starts + make_interval(mins => $9::int), $12, $13, $14, at.made, at.made,
       $18::uuid, $19::text, $20::boolean, $21::boolean
     FROM (SELECT s.starts, CASE WHEN $16::boolean THEN now() - make_interval(hours => $17::int)
               ELSE least(now(), s.starts) - interval '2 days' END AS made
             FROM (SELECT $15::timestamp AT TIME ZONE $11 AS starts) s) at
     RETURNING created_at AS made, ends_at AS ends`,
    [
      id,
      ctx.businessId(booking.business),
      owner,
      business.title,
      customer,
      booking.steps.at(-1)[1],
      probaUuid(`usluga:${booking.business}:${serviceIndex}`),
      serviceName,
      minutes,
      price * 100,
      zone,
      ctx.accounts[booking.customer].name,
      ctx.accounts[booking.customer].email,
      booking.steps.length,
      local,
      waiting,
      3 + index * 2,
      staff?.id ?? null,
      staff?.name ?? null,
      staff ? staff.woman : null,
      Boolean(staff?.woman && business.womenOnly),
    ],
  );
  const { made, ends } = rows[0];
  let previous = null;
  let last = made;
  for (const [version, [action, next]] of booking.steps.entries()) {
    const at =
      action === "create"
        ? made
        : action === "complete"
          ? new Date(ends.getTime() + 3_600_000)
          : new Date(made.getTime() + (action === "cancel" ? 20 : 3) * 3_600_000);
    await ctx.q(
      `INSERT INTO booking_entry_event (id, entry_id, actor_user_id, action, previous_status,
         next_status, previous_version, next_version, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        probaUuid(`${name}:${version}`),
        id,
        action === "create" || action === "cancel" ? customer : owner,
        action,
        previous,
        next,
        version,
        version + 1,
        at,
      ],
    );
    previous = next;
    last = at;
  }
  await ctx.q("UPDATE booking_entry SET updated_at = $2 WHERE id = $1", [id, last]);
}

async function seedThreads(ctx, threads = world.threads, prefix = "") {
  for (const [index, thread] of threads.entries())
    await ctx.step(() => insertThread(ctx, thread, `${prefix}${index}`));
}

/** One conversation with its messages; a message may carry a picture (`{ photo, small }`). */
async function insertThread(ctx, thread, name) {
  const index = Number(name.split(":").at(-1));
  const id = probaUuid(`razgovor:${name}`);
  const from = ctx.account(thread.from);
  const to = ctx.account(thread.business ? ctx.business(thread.business).owner : thread.to);
  // Two people are kept in the order of their ids; a business thread starts with who wrote.
  const [left, right] = thread.business || from < to ? [from, to] : [to, from];
  const start = thread.messages.length * 3 + 1 + index;
  await ctx.q(
    `INSERT INTO message_thread (id, kind, left_user_id, right_user_id, business_id,
       created_by_user_id, latest_sequence, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 0, now() - make_interval(hours => $7),
       now() - make_interval(hours => $7))`,
    [
      id,
      thread.business ? "business" : "person",
      left,
      right,
      thread.business ? ctx.businessId(thread.business) : null,
      from,
      start,
    ],
  );
  for (const user of [left, right])
    await ctx.q(
      "INSERT INTO message_thread_member (thread_id, user_id, read_sequence) VALUES ($1, $2, 0)",
      [id, user],
    );
  for (const [position, [sender, body, picture]] of thread.messages.entries()) {
    const sequence = position + 1;
    const hoursAgo = (thread.messages.length - position) * 3 - 2 + index;
    await ctx.q(
      "UPDATE message_thread SET latest_sequence = $2, updated_at = now() - make_interval(hours => $3) WHERE id = $1",
      [id, sequence, hoursAgo],
    );
    await ctx.q(
      `INSERT INTO message_message (id, thread_id, sender_user_id, sequence, body, created_at)
       VALUES ($1, $2, $3, $4, $5, now() - make_interval(hours => $6))`,
      [probaUuid(`poruka:${name}:${sequence}`), id, ctx.account(sender), sequence, body, hoursAgo],
    );
    if (picture) {
      // The picture is stored first, as an upload of the sender, and then tied to the message.
      const full = await ctx.photo(picture.photo);
      const small = await ctx.photo(picture.small);
      const imageId = probaUuid(`slika:${name}:${sequence}`);
      await ctx.q(
        `INSERT INTO message_image (id, thread_id, uploader_user_id, mime, width, height, bytes,
           thumb, created_at)
         VALUES ($1, $2, $3, 'image/webp', $4, $5, $6, $7, now() - make_interval(hours => $8))`,
        [
          imageId,
          id,
          ctx.account(sender),
          full.width,
          full.height,
          full.bytes,
          small.bytes,
          hoursAgo,
        ],
      );
      await ctx.q("UPDATE message_image SET message_id = $2 WHERE id = $1", [
        imageId,
        probaUuid(`poruka:${name}:${sequence}`),
      ]);
    }
    // Whoever wrote has read everything up to her own message.
    await ctx.q(
      "UPDATE message_thread_member SET read_sequence = $3 WHERE thread_id = $1 AND user_id = $2",
      [id, ctx.account(sender), sequence],
    );
  }
  // "Pročitano": the other side has opened the conversation after the last message.
  if (thread.read)
    await ctx.q("UPDATE message_thread_member SET read_sequence = $2 WHERE thread_id = $1", [
      id,
      thread.messages.length,
    ]);
}

async function seedPeople(ctx) {
  for (const [index, [asked, whom, accepted]] of world.connections.entries()) {
    const id = probaUuid(`veza:${index}`);
    const requester = ctx.account(asked);
    const other = ctx.account(whom);
    const [left, right] = requester < other ? [requester, other] : [other, requester];
    const days = accepted ? 12 + index : 1;
    await ctx.q(
      `INSERT INTO people_connection (id, left_user_id, right_user_id, requester_user_id, status,
         version, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'pending', 1, now() - make_interval(days => $5),
         now() - make_interval(days => $5))`,
      [id, left, right, requester, days],
    );
    await ctx.q(
      `INSERT INTO people_connection_event (id, connection_id, actor_user_id, action,
         previous_status, next_status, previous_version, next_version, created_at)
       VALUES ($1, $2, $3, 'request', NULL, 'pending', 0, 1, now() - make_interval(days => $4))`,
      [probaUuid(`veza:${index}:1`), id, requester, days],
    );
    if (!accepted) continue;
    await ctx.q(
      `UPDATE people_connection SET status = 'accepted', version = 2,
         updated_at = now() - make_interval(days => $2) WHERE id = $1`,
      [id, days - 1],
    );
    await ctx.q(
      `INSERT INTO people_connection_event (id, connection_id, actor_user_id, action,
         previous_status, next_status, previous_version, next_version, created_at)
       VALUES ($1, $2, $3, 'accept', 'pending', 'accepted', 1, 2, now() - make_interval(days => $4))`,
      [probaUuid(`veza:${index}:2`), id, other, days - 1],
    );
  }
  const member = ctx.account(world.saved.account);
  for (const [index, key] of world.saved.businesses.entries())
    await ctx.q(
      `INSERT INTO business_favorite (user_id, business_id, saved, version, created_at, updated_at)
       VALUES ($1, $2, true, 1, now() - make_interval(days => $3), now() - make_interval(days => $3))`,
      [member, ctx.businessId(key), 20 - index * 3],
    );
  for (const [index, [name, keys]] of world.saved.lists.entries()) {
    const list = probaUuid(`lista:${index}`);
    await ctx.q(
      `INSERT INTO saved_list (id, account_id, name, created_at, updated_at)
       VALUES ($1, $2, $3, now() - make_interval(days => $4), now() - make_interval(days => $4))`,
      [list, member, name, 8 - index * 2],
    );
    for (const key of keys)
      await ctx.q(
        "INSERT INTO saved_list_item (list_id, account_id, business_id) VALUES ($1, $2, $3)",
        [list, member, ctx.businessId(key)],
      );
  }
}

/** Reports, the inspector's tasks and findings, warnings and the suspension they bring. */
async function seedModeration(ctx) {
  const admin = ctx.account("admin");
  const inspector = ctx.account("inspektor");
  const evidence = async (table, column, id, name) => {
    const photo = await ctx.photo(name);
    await ctx.q(
      `INSERT INTO ${table} (${column}, slot, bytes, mime, width, height)
       VALUES ($1, 1, $2, 'image/webp', $3, $4)`,
      [id, photo.bytes, photo.width, photo.height],
    );
  };
  const report = (id, business, reporter, rule, details, hours) =>
    ctx.q(
      `INSERT INTO business_report (id, business_id, rule, details, reporter_user_id, from_guest,
         created_at)
       VALUES ($1, $2, $3, $4, $5, false, now() - make_interval(hours => $6))`,
      [id, ctx.businessId(business), rule, details, ctx.account(reporter), hours],
    );
  const inspection = async (id, business, reportId, rule, brief, hours, finding) => {
    await ctx.q(
      `INSERT INTO inspection (id, request_id, business_id, report_id, inspector_user_id, rule,
         brief, assigned_by, assigned_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() - make_interval(hours => $9))`,
      [
        id,
        probaUuid(`${id}:zahtjev`),
        ctx.businessId(business),
        reportId,
        inspector,
        rule,
        brief,
        admin,
        hours,
      ],
    );
    if (!finding) return;
    // A photo is added only while the task is still with the inspector.
    if (finding.photo) await evidence("inspection_image", "inspection_id", id, finding.photo);
    await ctx.q(
      `UPDATE inspection SET status = 'reported', finding = $2, observed = $3,
         visited_on = (now() - make_interval(hours => $4))::date,
         reported_at = now() - make_interval(hours => $4) WHERE id = $1`,
      [id, finding.finding, finding.observed, finding.hours],
    );
  };
  const sequence = new Map();
  for (const warning of world.warnings) {
    const business = ctx.business(warning.business);
    const id = probaUuid(`opomena:${warning.key}`);
    const hours = warning.days * 24;
    const number = (sequence.get(warning.business) ?? 0) + 1;
    sequence.set(warning.business, number);
    let reportId = null;
    let inspectionId = null;
    if (warning.report) {
      reportId = probaUuid(`prijava:${warning.key}`);
      await report(
        reportId,
        warning.business,
        warning.report.reporter,
        warning.rule,
        warning.report.details,
        hours + 30,
      );
    }
    if (warning.inspection) {
      inspectionId = probaUuid(`provjera:${warning.key}`);
      await inspection(
        inspectionId,
        warning.business,
        null,
        warning.rule,
        warning.inspection.brief,
        hours + 48,
        {
          finding: "confirmed",
          observed: warning.inspection.observed,
          hours: hours + 6,
        },
      );
    }
    await ctx.q(
      `INSERT INTO business_warning (id, request_id, business_id, owner_user_id, sequence, rule,
         finding, source, inspection_id, report_id, issued_by, issued_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now() - make_interval(hours => $12))`,
      [
        id,
        probaUuid(`opomena:${warning.key}:zahtjev`),
        ctx.businessId(warning.business),
        ctx.account(business.owner),
        number,
        warning.rule,
        warning.finding,
        inspectionId ? "inspector" : "administration",
        inspectionId,
        reportId,
        admin,
        hours,
      ],
    );
    // As the app does it: the finding and the report are closed by the warning they led to.
    if (inspectionId)
      await ctx.q(
        `UPDATE inspection SET status = 'warned', decided_by = $2,
           decided_at = now() - make_interval(hours => $3) WHERE id = $1`,
        [inspectionId, admin, hours],
      );
    if (reportId)
      await ctx.q(
        `UPDATE business_report SET status = 'warned', decided_by = $2,
           decided_at = now() - make_interval(hours => $3) WHERE id = $1`,
        [reportId, admin, hours],
      );
    if (warning.photo) await evidence("business_warning_image", "warning_id", id, warning.photo);
  }
  for (const item of world.reports) {
    const id = probaUuid(`prijava:${item.key}`);
    await report(id, item.business, item.reporter, item.rule, item.details, item.hours);
    if (item.dismissed)
      await ctx.q(
        `UPDATE business_report SET status = 'dismissed', decided_by = $2,
           decided_at = now() - make_interval(hours => $3) WHERE id = $1`,
        [id, admin, item.hours - 20],
      );
    if (!item.inspection) continue;
    await ctx.q("UPDATE business_report SET status = 'inspecting' WHERE id = $1", [id]);
    const task = item.inspection;
    await inspection(
      probaUuid(`provjera:${item.key}`),
      item.business,
      id,
      item.rule,
      task.brief,
      task.hours,
      task.finding
        ? {
            finding: task.finding,
            observed: task.observed,
            hours: task.daysAgo * 24,
            photo: task.photo,
          }
        : null,
    );
  }
}

/** A ticket in the administration's queue; `topic` is the help centre's kind (default "ostalo"). */
function insertSupportRequest(ctx, request) {
  return ctx.q(
    `INSERT INTO support_request (id, actor_id, subject, reference, details, created_at)
     VALUES ($1, $2, $3, $4, $5, now() - make_interval(hours => $6))`,
    [
      probaUuid(`podrska:${request.key}`),
      ctx.account(request.actor),
      request.subject,
      request.subject === "warning"
        ? probaUuid(`opomena:${request.warning}`)
        : `${request.topic ?? "ostalo"}--${probaUuid(`podrska:${request.key}:tema`)}`,
      request.details,
      request.hours,
    ],
  );
}

async function seedQueues(ctx) {
  for (const request of world.supportRequests) await insertSupportRequest(ctx, request);
  for (const investor of world.investors)
    await ctx.q(
      `INSERT INTO investor_application (id, created_at, name, email, phone, town, amount_range,
         models, consent_at, status, admin_note, updated_at, updated_by)
       VALUES ($1, now() - make_interval(hours => $2), $3, $4, $5, $6, $7, $8,
         now() - make_interval(hours => $2), $9, $10,
         CASE WHEN $11::text IS NOT NULL THEN now() - make_interval(hours => $2 - 24) END, $11)`,
      [
        probaUuid(`investitor:${investor.key}`),
        investor.hours,
        investor.name,
        investor.email,
        investor.phone,
        investor.town,
        investor.amount,
        investor.models,
        investor.status ?? "new",
        investor.note ?? "",
        investor.status ? ctx.account("admin") : null,
      ],
    );
  const article = world.draftArticle;
  await ctx.q(
    `INSERT INTO blog_article (slug, category, title, excerpt, body) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (slug) DO NOTHING`,
    [article.slug, article.category, article.title, article.excerpt, article.body],
  );
}

/** Ahi credits given by the seed and what was switched on with them; mode "test" only. */
async function seedSponsored(ctx) {
  const admin = ctx.account("admin");
  for (const [key, amount] of world.credits)
    await ctx.q(
      `INSERT INTO credit_ledger (user_id, mode, kind, delta, entry_key, created_at)
       VALUES ($1, 'test', 'admin', $2, $3, now() - interval '5 days')`,
      [ctx.account(key), amount, `proba:pocetno:${key}`],
    );
  for (const placement of world.placements) {
    const business = ctx.business(placement.business);
    const businessId = ctx.businessId(placement.business);
    const owner = ctx.account(business.owner);
    const id = probaUuid(`isticanje:${placement.key}`);
    const scopeKey =
      placement.kind === "banner"
        ? placement.city
        : (
            await ctx.q("SELECT category_id::text AS key FROM directory_business WHERE id = $1", [
              businessId,
            ])
          ).rows[0].key;
    await ctx.q(
      "INSERT INTO promotion_scope (kind, scope_key) VALUES ($1, $2) ON CONFLICT (kind, scope_key) DO NOTHING",
      [placement.kind, scopeKey],
    );
    const pending = placement.state === "pending" || placement.state === "rejected";
    const confirmedBy = pending ? null : placement.state === "approved" ? admin : owner;
    const { rows } = await ctx.q(
      `INSERT INTO promotion_order (id, business_id, owner_id, kind, scope_id, scope_key,
         duration_days, starts_at, ends_at, amount_bam_minor, amount_eur_minor, payment_reference,
         status, confirmed_by, confirmed_at, manual, paid_credits, credit_mode, request_id, created_at)
       SELECT $1, $2, $3, $4::text, s.id, s.scope_key, $5::int, at.starts,
         at.starts + $5::int * interval '24 hours', p.amount_bam_minor,
         round(p.amount_bam_minor::numeric * 100000 / 195583), $6, $7, $8::text,
         CASE WHEN $8::text IS NOT NULL THEN at.starts END, false, p.amount_bam_minor / 10, 'test',
         $9, now() - make_interval(hours => $10::int)
       FROM promotion_scope s, promotion_price p,
         (SELECT now() - make_interval(hours => $10::int - $11::int) AS starts) at
       WHERE s.kind = $4::text AND s.scope_key = $12 AND p.kind = $4::text AND p.duration_days = $5::int
       RETURNING paid_credits AS credits`,
      [
        id,
        businessId,
        owner,
        placement.kind,
        placement.days,
        `AHI-${id.replaceAll("-", "")}`,
        pending ? "pending" : "active",
        confirmedBy,
        probaUuid(`isticanje:${placement.key}:zahtjev`),
        placement.hours,
        // An approved banner starts when the administration approves it, a little after the order.
        placement.state === "approved" ? 3 : 0,
        scopeKey,
      ],
    );
    if (rows.length !== 1) throw new Error(`proba_placement_price_missing:${placement.key}`);
    await ctx.q(
      `INSERT INTO credit_ledger (user_id, mode, kind, delta, entry_key, promotion_order_id, created_at)
       VALUES ($1, 'test', 'spend', $2, $3, $4, now() - make_interval(hours => $5))`,
      [owner, -rows[0].credits, `spend:promotion:${id}`, id, placement.hours],
    );
    if (placement.state === "rejected") {
      // Turned down: the order is cancelled, keeps no picture and the credits come back (trigger).
      await ctx.q("UPDATE promotion_order SET status = 'cancelled' WHERE id = $1", [id]);
    } else if (placement.photo) {
      const photo = await ctx.photo(placement.photo);
      await ctx.q(
        `INSERT INTO promotion_banner_image (order_id, mime, bytes, width, height)
         VALUES ($1, 'image/webp', $2, $3, $4)`,
        [id, photo.bytes, photo.width, photo.height],
      );
    }
  }
}

const reelId = (key) => probaUuid(`reel:${key}`);

async function reelParts(ctx, reel) {
  const video = await ctx.file("reels", `${reel.video}.mp4`);
  const poster = await ctx.file("foto", `${reel.video}.webp`);
  const parts = [[-1, poster]];
  for (let index = 0; index * reelPartBytes < video.length; index++)
    parts.push([index, video.subarray(index * reelPartBytes, (index + 1) * reelPartBytes)]);
  for (const [index, bytes] of parts)
    await ctx.q(
      `INSERT INTO business_reel_part (reel_id, part_index, bytes) VALUES ($1, $2, $3)
       ON CONFLICT (reel_id, part_index) DO NOTHING`,
      [reelId(reel.key), index, bytes],
    );
  return video.length;
}

async function seedReels(ctx) {
  const admin = ctx.account("admin");
  for (const reel of world.reels) {
    const id = reelId(reel.key);
    const size = reel.video ? (await ctx.file("reels", `${reel.video}.mp4`)).length : 198_163;
    // Made a day or more ago, so a seeded Reel does not use up today's allowance of its owner.
    await ctx.q(
      `INSERT INTO business_reel (id, business_id, submitted_by, title, caption, status,
         source_size, duration_ms, has_poster, created_at)
       VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8,
         now() - make_interval(days => $9, hours => 2))`,
      [
        id,
        ctx.businessId(reel.business),
        ctx.account(ctx.business(reel.business).owner),
        reel.title,
        reel.caption,
        size,
        world.reelDurationMs,
        Boolean(reel.video),
        reel.days,
      ],
    );
    if (reel.video) await reelParts(ctx, reel);
    if (reel.state === "published")
      await ctx.q(
        `UPDATE business_reel SET status = 'published', reviewed_by = $2,
           reviewed_at = clock_timestamp(), published_at = clock_timestamp() WHERE id = $1`,
        [id, admin],
      );
    if (reel.state === "rejected")
      await ctx.q(
        `UPDATE business_reel SET status = 'rejected', reviewed_by = $2,
           reviewed_at = now() - make_interval(days => $4), review_reason = $3 WHERE id = $1`,
        [id, admin, reel.reason, reel.days - 1],
      );
  }
}

/** Photos added to a gallery after the ones the business has from the base. */
async function addGallery(ctx, gallery) {
  for (const [key, photos] of gallery) {
    const from = (ctx.business(key).gallery ?? []).length;
    for (const [index, name] of photos.entries())
      await ctx.step(() =>
        insertImage(ctx, ctx.businessId(key), "gallery", from + index + 1, name),
      );
  }
}

/**
 * Changes to what the base seeded, each made only while the seeded value still stands: a
 * business whose amenities, a menu whose suppliers or a profile whose skills were changed in
 * the trial keeps what it was given there.
 */
async function addDetails(ctx, dodatak) {
  for (const [key, amenities] of dodatak.amenities ?? []) {
    const id = ctx.businessId(key);
    // The details carry the version of their business, and a change must raise it.
    const { rows } = await ctx.q(
      `UPDATE directory_business b SET version = b.version + 1
       WHERE b.id = $1 AND b.deleted_at IS NULL AND b.editorial_revision IS NULL AND EXISTS (
         SELECT 1 FROM directory_business_details d
         WHERE d.business_id = b.id AND d.business_version = b.version AND d.amenities = $2::text[])
       RETURNING b.version`,
      [id, ctx.business(key).amenities],
    );
    if (!rows.length) {
      ctx.leftOut(`pogodnosti:${key}`);
      continue;
    }
    await ctx.q(
      `UPDATE directory_business_details SET amenities = $2::text[], business_version = $3,
         updated_at = now() WHERE business_id = $1`,
      [id, amenities, rows[0].version],
    );
  }
  for (const [key, suppliers] of dodatak.meat ?? []) {
    if (key !== world.menu.business) throw new Error(`proba_menu_unknown:${key}`);
    const { rows } = await ctx.q(
      `UPDATE business_menu SET meat = $3::jsonb, version = version + 1, updated_at = now()
       WHERE business_id = $1 AND meat = $2::jsonb RETURNING version`,
      [
        ctx.businessId(key),
        JSON.stringify(world.menu.meat),
        JSON.stringify([...world.menu.meat, ...suppliers]),
      ],
    );
    if (!rows.length) ctx.leftOut(`meso:${key}`);
  }
  for (const [key, skills] of dodatak.skills ?? []) {
    const { rows } = await ctx.q(
      `UPDATE personal_profile SET skills = $2::text[], version = version + 1, updated_at = now()
       WHERE user_id = $1 AND skills = '{}' RETURNING version`,
      [ctx.account(key), skills],
    );
    if (!rows.length) ctx.leftOut(`vjestine:${key}`);
  }
}

/** Reviews of a supplement: a member's, or a guest's that counts once the guest confirmed it. */
async function addReviews(ctx, reviews) {
  const admin = ctx.account("admin");
  for (const review of reviews)
    await ctx.step(async () => {
      const business = ctx.business(review.business);
      const id = probaUuid(`recenzija:${review.business}:${review.author ?? review.guest.email}`);
      await ctx.q(
        `INSERT INTO business_review (id, business_id, author_user_id, rating, body, version,
           created_at, updated_at, visit_date, guest_name, guest_email)
         VALUES ($1, $2, $3, $4, $5, 1, now() - make_interval(days => $6),
           now() - make_interval(days => $6), (now() - make_interval(days => $6 + 1))::date, $7, $8)`,
        [
          id,
          ctx.businessId(review.business),
          review.author ? ctx.account(review.author) : null,
          review.rating,
          review.body,
          review.days,
          review.guest?.name ?? null,
          review.guest?.email ?? null,
        ],
      );
      // A guest's review is shown once she opened the link from her e-mail.
      if (review.guest)
        await ctx.q(
          `UPDATE business_review SET guest_confirmed_at = created_at + interval '20 minutes',
             version = version + 1 WHERE id = $1`,
          [id],
        );
      if (review.reply)
        await ctx.q(
          `INSERT INTO business_review_reply (review_id, author_user_id, body, created_at, updated_at)
           VALUES ($1, $2, $3, now() - make_interval(days => $4), now() - make_interval(days => $4))`,
          [id, ctx.account(business.owner), review.reply.body, review.reply.days],
        );
      if (review.proof) {
        // "Uz dokaz": the administration accepted the photo of the visit.
        const photo = await ctx.photo(review.proof);
        await ctx.q(
          `INSERT INTO business_review_proof (review_id, bytes, mime, width, height, uploaded_at,
             decision, decided_by, decided_at)
           VALUES ($1, $2, 'image/webp', $3, $4, now() - make_interval(days => $5),
             'accepted', $6, now() - make_interval(days => $5) + interval '5 hours')`,
          [id, photo.bytes, photo.width, photo.height, review.days, admin],
        );
      }
    });
}

async function addStaff(ctx, staff) {
  for (const [key, people] of staff)
    for (const [name] of people) {
      const person = ctx.staff(key, name);
      await ctx.step(() =>
        ctx.q(
          `INSERT INTO booking_staff (id, business_id, name, title, woman, position)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            person.id,
            ctx.businessId(key),
            person.name,
            person.title,
            person.woman,
            person.position,
          ],
        ),
      );
    }
}

const requestStatus = { request: "requested", approve: "confirmed", decline: "declined" };
/** The state a stay or a rental ends in after its events; a block is confirmed at once. */
const statusAfter = (steps) =>
  steps.at(-1) === "cancel" ? "cancelled" : (requestStatus[steps.at(-1)] ?? "confirmed");

/**
 * When the events of a stay or a rental happened. A request that still waits was sent `hours`
 * ago; the others three days before their start or, when the start is still ahead, three days
 * ago, so that every answer lies in the past. `start` is the first day, a date.
 */
function eventTimes(steps, start, hours, now = Date.now()) {
  const waiting = steps.length === 1 && steps[0] === "request";
  const made = waiting
    ? now - hours * 3_600_000
    : Math.min(now, Date.parse(`${start}T12:00:00Z`)) - 3 * 86_400_000;
  const after = { approve: 4, decline: 6, cancel: 26 };
  return steps.map((step) => new Date(made + (after[step] ?? 0) * 3_600_000));
}

/** Stays and rentals keep no request key of the seed's own: one made of the row's id will do. */
const fingerprintOf = (id) => createHash("sha256").update(`ahibizz-proba:${id}`).digest("hex");

/** The first free place among the units or vehicles of a business, as the app picks it. */
const freeSlot = (table) =>
  `(SELECT min(slot) FROM generate_series(1, 200) slot WHERE NOT EXISTS (
     SELECT 1 FROM ${table} taken WHERE taken.business_id = $2 AND taken.free_slot = slot))`;

/** Accommodation: the units of a business, their photos from its gallery and the stays. */
async function seedStays(ctx, stays) {
  const business = ctx.business(stays.business);
  const businessId = ctx.businessId(stays.business);
  const owner = ctx.account(business.owner);
  const unitId = (key) => probaUuid(`jedinica:${stays.business}:${key}`);
  for (const unit of stays.units)
    await ctx.step(async () => {
      const { rows } = await ctx.q(
        `INSERT INTO stay_unit (id, business_id, name, type, beds, description, price_minor,
           enabled, free_slot)
         SELECT $1::uuid, b.id, $3::text, $4::text, $5::smallint, $6::text, $7::int, true,
           ${freeSlot("stay_unit")}
         FROM directory_business b WHERE b.id = $2 AND b.deleted_at IS NULL
         RETURNING id`,
        [
          unitId(unit.key),
          businessId,
          unit.name,
          unit.type,
          unit.beds,
          unit.description,
          unit.price * 100,
        ],
      );
      if (!rows.length) throw held(`jedinica:${unit.key}`);
      // A photo the gallery no longer has is simply not shown with the unit.
      await ctx.q(
        `INSERT INTO stay_unit_photo (unit_id, business_id, slot, position)
         SELECT $1, $2, image.slot, wanted.position
         FROM unnest($3::int[]) WITH ORDINALITY wanted(slot, position)
         JOIN directory_business_image image
           ON image.business_id = $2 AND image.kind = 'gallery' AND image.slot = wanted.slot`,
        [unitId(unit.key), businessId, unit.photos],
      );
    });
  const series = stays.series ? `${stays.series}:` : "";
  for (const [index, booking] of stays.bookings.entries())
    await ctx.step(async () => {
      const id = probaUuid(`boravak:${stays.business}:${series}${index}`);
      const guest = booking.guest ? ctx.account(booking.guest) : null;
      const checkIn = probaDate(booking.from);
      const { rows } = await ctx.q(
        `INSERT INTO stay_booking (id, business_id, unit_id, unit_key, actor_user_id, request_id,
           fingerprint, unit_version, unit_name, business_title, timezone, customer_id,
           customer_name, kind, status, check_in, check_out, price_minor, total_minor, version,
           adults, children, cancel_days, cancel_note)
         SELECT $1::uuid, u.business_id, u.id, u.unit_key, $2::text, $3::uuid, $4::text, u.version,
           u.name, b.title, $5::text, $6::text, $7::text, $8::text, $9::text, $10::date, $11::date,
           u.price_minor,
           CASE WHEN $8::text = 'block' THEN 0
             ELSE u.price_minor::bigint * ($11::date - $10::date) END,
           $12::int, $14::smallint, $15::smallint, $16::smallint, $17::text
         FROM stay_unit u JOIN directory_business b ON b.id = u.business_id
         WHERE u.id = $13 AND u.archived_at IS NULL
         RETURNING id`,
        [
          id,
          guest ?? owner,
          probaUuid(`boravak:${stays.business}:${series}${index}:zahtjev`),
          fingerprintOf(id),
          zone,
          guest,
          guest ? ctx.accounts[booking.guest].name : null,
          guest ? "customer" : "block",
          statusAfter(booking.steps),
          checkIn,
          probaDate(booking.to),
          booking.steps.length,
          unitId(booking.unit),
          booking.adults ?? null,
          booking.children ?? null,
          booking.cancelDays ?? null,
          booking.cancelNote ?? null,
        ],
      );
      if (!rows.length) throw held(`boravak:${index}`);
      const times = eventTimes(booking.steps, checkIn, 2 + index * 3);
      for (const [position, action] of booking.steps.entries())
        await ctx.q(
          `INSERT INTO stay_booking_event (booking_id, version, actor_user_id, action, created_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            id,
            position + 1,
            action === "request" || action === "cancel" ? guest : owner,
            action,
            times[position],
          ],
        );
    });
}

/** Vehicle rental: the vehicles of a business, each with a photo of its gallery, and requests. */
async function seedRentals(ctx, rentals) {
  const business = ctx.business(rentals.business);
  const businessId = ctx.businessId(rentals.business);
  const owner = ctx.account(business.owner);
  const vehicleId = (key) => probaUuid(`vozilo:${rentals.business}:${key}`);
  for (const vehicle of rentals.vehicles)
    await ctx.step(async () => {
      const { rows } = await ctx.q(
        `INSERT INTO rental_vehicle (id, business_id, name, brand, model, year, seats, fuel,
           transmission, description, photo_slot, price_minor, price_unit, enabled, free_slot)
         SELECT $1::uuid, b.id, $3::text, $4::text, $5::text, $6::smallint, $7::smallint, $8::text,
           $9::text, $10::text,
           (SELECT image.slot FROM directory_business_image image
             WHERE image.business_id = b.id AND image.kind = 'gallery' AND image.slot = $11::int),
           $12::int, $13::text, true, ${freeSlot("rental_vehicle")}
         FROM directory_business b WHERE b.id = $2 AND b.deleted_at IS NULL
         RETURNING id`,
        [
          vehicleId(vehicle.key),
          businessId,
          vehicle.name,
          vehicle.brand,
          vehicle.model,
          vehicle.year,
          vehicle.seats,
          vehicle.fuel,
          vehicle.transmission,
          vehicle.description,
          vehicle.photo,
          vehicle.price * 100,
          vehicle.unit,
        ],
      );
      if (!rows.length) throw held(`vozilo:${vehicle.key}`);
    });
  for (const [index, booking] of rentals.bookings.entries())
    await ctx.step(async () => {
      const id = probaUuid(`najam:${rentals.business}:${index}`);
      const guest = booking.guest ? ctx.account(booking.guest) : null;
      const [fromDay, fromHour] = booking.from;
      const [toDay, toHour] = booking.to;
      const { rows } = await ctx.q(
        `INSERT INTO rental_booking (id, business_id, vehicle_id, vehicle_key, actor_user_id,
           request_id, fingerprint, vehicle_version, vehicle_name, business_title, timezone,
           customer_id, customer_name, kind, status, starts_at, ends_at, price_minor, price_unit,
           total_minor, version)
         SELECT $1::uuid, v.business_id, v.id, v.vehicle_key, $2::text, $3::uuid, $4::text,
           v.version, v.name, b.title, $5::text, $6::text, $7::text, $8::text, $9::text,
           at.starts, at.ends, v.price_minor, v.price_unit,
           CASE WHEN $8::text = 'block' THEN 0
             ELSE ceil(extract(epoch FROM at.ends - at.starts)
               / CASE v.price_unit WHEN 'hour' THEN 3600 ELSE 86400 END)::bigint * v.price_minor END,
           $10::int
         FROM rental_vehicle v JOIN directory_business b ON b.id = v.business_id,
           (SELECT ($11::date + make_interval(hours => $12::int)) AT TIME ZONE $5::text AS starts,
              ($13::date + make_interval(hours => $14::int)) AT TIME ZONE $5::text AS ends) at
         WHERE v.id = $15 AND v.archived_at IS NULL
         RETURNING id`,
        [
          id,
          guest ?? owner,
          probaUuid(`najam:${rentals.business}:${index}:zahtjev`),
          fingerprintOf(id),
          zone,
          guest,
          guest ? ctx.accounts[booking.guest].name : null,
          guest ? "customer" : "block",
          statusAfter(booking.steps),
          booking.steps.length,
          probaDate(fromDay),
          fromHour,
          probaDate(toDay),
          toHour,
          vehicleId(booking.vehicle),
        ],
      );
      if (!rows.length) throw held(`najam:${index}`);
      const times = eventTimes(booking.steps, probaDate(fromDay), 4 + index * 3);
      for (const [position, action] of booking.steps.entries())
        await ctx.q(
          `INSERT INTO rental_booking_event (booking_id, version, actor_user_id, action, created_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            id,
            position + 1,
            action === "request" || action === "cancel" ? guest : owner,
            action,
            times[position],
          ],
        );
    });
}

/** The order of a gallery, only while its owner has not set one. */
async function addGalleryOrder(ctx, orders) {
  for (const [key, order] of orders) {
    const { rows } = await ctx.q(
      `UPDATE directory_business SET gallery_order = $2::integer[]
       WHERE id = $1 AND deleted_at IS NULL AND gallery_order = '{}' RETURNING id`,
      [ctx.businessId(key), order],
    );
    if (!rows.length) ctx.leftOut(`redoslijed:${key}`);
  }
}

/** The most guests of a unit, only while it has none, and the rules of the accommodation. */
async function addStayRules(ctx, stayRules) {
  const businessId = ctx.businessId(stayRules.business);
  for (const [unit, guests] of stayRules.maxGuests ?? []) {
    const { rows } = await ctx.q(
      `UPDATE stay_unit SET max_guests = $2::smallint
       WHERE id = $1 AND archived_at IS NULL AND max_guests IS NULL RETURNING id`,
      [probaUuid(`jedinica:${stayRules.business}:${unit}`), guests],
    );
    if (!rows.length) ctx.leftOut(`osobe:${unit}`);
  }
  const rules = stayRules.rules;
  if (rules)
    await ctx.step(() =>
      ctx.q(
        `INSERT INTO stay_rules (business_id, cancel_days, cancel_note, check_in_from,
           check_out_until, smoking, pets, gatherings, quiet_from, quiet_until, extra_rules)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          businessId,
          rules.cancelDays,
          rules.cancelNote,
          rules.checkInFrom,
          rules.checkOutUntil,
          rules.smoking,
          rules.pets,
          rules.gatherings,
          rules.quietFrom,
          rules.quietUntil,
          rules.extra,
        ],
      ),
    );
}

/** News of the app, published now: after every seeded account was made, so each of them sees it. */
async function addNews(ctx, news) {
  const admin = ctx.account("admin");
  for (const item of news)
    await ctx.step(async () => {
      const id = probaUuid(`novost:${item.key}`);
      await ctx.q(
        `INSERT INTO app_news (id, status, title, body, button_label, button_target,
           published_at, created_by, updated_by)
         VALUES ($1, 'published', $2, $3, $4, $5, now(), $6, $6)`,
        [id, item.title, item.body, item.button?.label ?? null, item.button?.target ?? null, admin],
      );
      for (const [locale, text] of Object.entries(item.translations ?? {}))
        await ctx.q(
          `INSERT INTO app_news_translation (news_id, locale, title, body, button_label)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, locale, text.title, text.body, text.button ?? null],
        );
    });
}

/**
 * One supplement, section by section (proba-dodaci.mjs says what each holds). Its accounts were
 * made with the others, by seedAccounts. A later feature that needs rows of a new kind adds its
 * section to the supplement and one line here.
 */
async function seedDodatak(ctx, dodatak, placement) {
  for (const business of dodatak.businesses ?? [])
    await ctx.step(() => insertBusiness(ctx, placement, business));
  await addGallery(ctx, dodatak.gallery ?? []);
  await addDetails(ctx, dodatak);
  await addReviews(ctx, dodatak.reviews ?? []);
  await addStaff(ctx, dodatak.staff ?? []);
  await seedBookings(ctx, dodatak.bookings ?? [], `termin:${dodatak.key}`);
  for (const key of dodatak.rulesConsent ?? [])
    await ctx.step(() =>
      ctx.q("INSERT INTO community_rules_acceptance (account_id, rules_version) VALUES ($1, $2)", [
        ctx.account(key),
        probaRulesVersion,
      ]),
    );
  if (dodatak.galleryOrder) await addGalleryOrder(ctx, dodatak.galleryOrder);
  if (dodatak.stayRules) await addStayRules(ctx, dodatak.stayRules);
  if (dodatak.stays) await seedStays(ctx, dodatak.stays);
  if (dodatak.rentals) await seedRentals(ctx, dodatak.rentals);
  for (const request of dodatak.supportRequests ?? [])
    await ctx.step(() => insertSupportRequest(ctx, request));
  if (dodatak.threads) await seedThreads(ctx, dodatak.threads, `${dodatak.key}:`);
  if (dodatak.news) await addNews(ctx, dodatak.news);
}

async function begin(client) {
  await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
  await client.query("SET LOCAL lock_timeout = '10s'");
  await client.query("SET LOCAL statement_timeout = '120s'");
  await client.query("SELECT pg_advisory_xact_lock($1, $2)", [4278345, 7]);
}

/** The seed's mark with what it says, or null in a database the seed has not filled. */
async function readMark(client) {
  const { rows } = await client.query("SELECT value FROM platform_settings WHERE key = $1", [
    probaMarkerKey,
  ]);
  return rows.length ? (rows[0].value ?? {}) : null;
}

async function seeded(client) {
  return (await readMark(client)) !== null;
}

/**
 * What a trial start asks before it migrates anything: is this database empty or the trial's
 * own? Only reads. `refused` means it holds accounts the seed did not make.
 */
export async function guardProbaDatabase({ client, env = process.env }) {
  if (!probaMode(env)) return { status: "off" };
  const { rows } = await client.query(
    "SELECT to_regclass('public.auth_user') IS NOT NULL AS accounts, to_regclass('public.platform_settings') IS NOT NULL AS settings",
  );
  if (!rows[0]?.accounts) return { status: "empty" };
  if (rows[0].settings && (await seeded(client))) return { status: "own" };
  const existing = await client.query("SELECT count(*)::int AS count FROM auth_user");
  return existing.rows[0].count > 0
    ? { status: "refused", reason: "foreign_database" }
    : { status: "empty" };
}

/**
 * The seed itself, in one transaction on one connection. Returns `{ status: "refused", reason }`
 * without touching the database when the settings forbid it, `{ status: "already" }` without a
 * write when the database was filled before and its mark names every supplement,
 * `{ status: "seeded", ...counts }` for a new database, which gets the base and every
 * supplement, or `{ status: "supplemented", ...counts, dodaci, skipped }` for a seeded database
 * whose mark did not name the supplements in `dodaci` yet: they were added, once, and `skipped`
 * of their rows were left out because the trial already held something of its own there.
 */
export async function seedProba({ client, env = process.env, directory = defaultDirectory }) {
  const refusal = probaSeedRefusal(env);
  if (refusal) return { status: "refused", reason: refusal };
  await begin(client);
  try {
    const mark = await readMark(client);
    const applied = Array.isArray(mark?.dodaci) ? mark.dodaci : [];
    const pending = mark ? dodaci.filter((dodatak) => !applied.includes(dodatak.key)) : dodaci;
    if (mark && !pending.length) {
      await client.query("ROLLBACK");
      return { status: "already" };
    }
    if (!mark) {
      const existing = await client.query("SELECT count(*)::int AS count FROM auth_user");
      if (existing.rows[0].count > 0) {
        await client.query("ROLLBACK");
        return { status: "refused", reason: "foreign_accounts" };
      }
    }
    const ctx = context(client, directory, { base: !mark, pending });
    await seedAccounts(ctx, env.AHIBIZZ_PROBA_PASSWORD);
    let placement;
    if (ctx.base) {
      placement = await seedCategories(ctx);
      await seedBusinesses(ctx, placement);
      await seedReviews(ctx);
      await seedBookings(ctx);
      await seedThreads(ctx);
      await seedPeople(ctx);
      await seedModeration(ctx);
      await seedQueues(ctx);
      await seedSponsored(ctx);
      await seedReels(ctx);
    } else placement = await categoryPlacement(ctx);
    for (const dodatak of pending) await seedDodatak(ctx, dodatak, placement);
    const counts = {
      accounts: Object.keys(ctx.accounts).length,
      businesses: ctx.businesses.length,
    };
    const value = JSON.stringify({
      ...(mark ?? { seededAt: new Date().toISOString() }),
      ...counts,
      dodaci: [...applied, ...pending.map((dodatak) => dodatak.key)],
    });
    await client.query(
      mark
        ? "UPDATE platform_settings SET value = $2::jsonb, updated_at = now() WHERE key = $1"
        : "INSERT INTO platform_settings (key, value) VALUES ($1, $2::jsonb)",
      [probaMarkerKey, value],
    );
    await client.query("COMMIT");
    return mark
      ? {
          status: "supplemented",
          ...counts,
          dodaci: pending.map((dodatak) => dodatak.key),
          skipped: ctx.skipped,
        }
      : { status: "seeded", ...counts };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

/**
 * Sets the seeded Reels that were published back to "now" with their video, at every start of
 * the trial app: a published Reel lasts 24 hours and then loses its video. A Reel the
 * administration removed, or its owner withdrew, stays as they left it.
 */
export async function refreshProbaReels({
  client,
  env = process.env,
  directory = defaultDirectory,
}) {
  if (!probaMode(env)) return { status: "off", refreshed: 0 };
  await begin(client);
  try {
    if (!(await seeded(client))) {
      await client.query("ROLLBACK");
      return { status: "unseeded", refreshed: 0 };
    }
    const ctx = context(client, directory);
    let refreshed = 0;
    for (const reel of world.reels) {
      if (!reel.video) continue;
      const { rows } = await client.query(
        `UPDATE business_reel SET status = 'published', has_poster = true,
           published_at = clock_timestamp()
         WHERE id = $1 AND status IN ('published', 'expired') RETURNING id`,
        [reelId(reel.key)],
      );
      if (!rows.length) continue;
      await reelParts(ctx, reel);
      refreshed++;
    }
    await client.query("COMMIT");
    return { status: "refreshed", refreshed };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

/** What an operator reads in the log; never a value of a setting, never a row. */
function describe(error) {
  const code = typeof error?.code === "string" ? ` (${error.code})` : "";
  const message = error instanceof Error ? error.message.split("\n")[0].slice(0, 200) : "unknown";
  return `${message}${code}`;
}

async function connect() {
  const { readDatabaseConfiguration } = await import("../src/server/env.ts");
  const configuration = readDatabaseConfiguration(process.env);
  if (!configuration) return null;
  const { default: pg } = await import("pg");
  const client = new pg.Client({
    connectionString: configuration.connectionString,
    ssl: configuration.ssl,
    connectionTimeoutMillis: 5000,
    application_name: "ahibizz-proba-seed",
  });
  await client.connect();
  return client;
}

/** `--guard`: exit code 78 stops the start before the migrations; 0 lets it go on. */
async function guard() {
  if (!probaMode(process.env)) return;
  const client = await connect();
  if (!client) return;
  try {
    const result = await guardProbaDatabase({ client });
    if (result.status !== "refused") return;
    console.error(probaRefusalText.foreign_database);
    process.exitCode = 78;
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  const refusal = probaSeedRefusal(process.env);
  if (refusal) {
    console.log(probaRefusalText[refusal]);
    return;
  }
  const client = await connect();
  if (!client) {
    console.log(probaRefusalText.database_missing);
    return;
  }
  try {
    const result = await seedProba({ client });
    if (result.status === "refused") console.log(probaRefusalText[result.reason]);
    else if (result.status === "already")
      console.log("Proba seed: this database was seeded before; nothing was added.");
    else if (result.status === "supplemented")
      console.log(
        `Proba seed: added ${result.dodaci.join(", ")} to the seeded database (now ${result.accounts} accounts, ${result.businesses} businesses)${result.skipped ? `; ${result.skipped} rows were left out because the trial holds its own there` : ""}.`,
      );
    else
      console.log(
        `Proba seed: done (${result.accounts} accounts, ${result.businesses} businesses).`,
      );
    const reels = await refreshProbaReels({ client });
    if (reels.status === "refreshed")
      console.log(`Proba seed: ${reels.refreshed} seeded Reels are published again from now.`);
  } finally {
    await client.end().catch(() => {});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const guarding = process.argv.includes("--guard");
  try {
    await (guarding ? guard() : main());
  } catch (error) {
    console.error(
      guarding
        ? `Proba could not check its database; the start stops here: ${describe(error)}`
        : `Proba seed failed; nothing was kept: ${describe(error)}`,
    );
    process.exitCode = 1;
  }
}
