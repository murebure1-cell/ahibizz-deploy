// Fills the trial app's own empty database once with the invented world of proba-data.mjs
// (docs/handover/PROBA.md). scripts/start.mjs runs it after the migrations, only while
// AHIBIZZ_PROBA=1. It refuses on the live app's address, without the accounts' password and on a
// database that already holds accounts; it never deletes anything; a database it has filled is
// left as it is, apart from the seeded Reels, which it sets back to "now" (a Reel lasts a day).
// With --guard it only looks, before the migrations: a trial start stops there when the database
// holds accounts the seed did not make, so the trial can never migrate the live app's database.
// The password comes from AHIBIZZ_PROBA_PASSWORD and is never printed or stored in the clear.
import { createHash, randomBytes, scrypt } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as world from "./proba-data.mjs";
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

/** A day counted from today on Sarajevo's clock; a Sunday moves one day away from today. */
export function probaDay(offset, now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + (offset < 0 ? -1 : 1));
  return day.toISOString().slice(0, 10);
}

function context(client, directory) {
  let popis;
  const files = new Map();
  return {
    q: (text, values) => client.query(text, values),
    account: (key) => {
      if (!Object.hasOwn(world.accounts, key)) throw new Error(`proba_account_unknown:${key}`);
      return probaAccountId(key);
    },
    business: (key) => {
      const found = world.businesses.find((business) => business.key === key);
      if (!found) throw new Error(`proba_business_unknown:${key}`);
      return found;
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

async function seedAccounts(ctx, password) {
  for (const [key, account] of Object.entries(world.accounts)) {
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
  for (const [key, account] of Object.entries(world.accounts)) {
    if (!account.package) continue;
    await ctx.q("INSERT INTO account_package (user_id, package, version) VALUES ($1, $2, 1)", [
      ctx.account(key),
      account.package,
    ]);
    await ctx.q(
      `INSERT INTO account_package_decision (user_id, result_version, previous_package, package,
         actor_user_id, reason)
       VALUES ($1, 1, 'basic', $2, $3, 'Članarina dodijeljena za probu.')`,
      [ctx.account(key), account.package, admin],
    );
  }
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

async function seedBusinesses(ctx, placement) {
  const admin = ctx.account("admin");
  const image = (id, kind, slot, photo) =>
    ctx.q(
      `INSERT INTO directory_business_image (business_id, kind, slot, bytes, mime, width, height, version)
       VALUES ($1, $2, $3, $4, 'image/webp', $5, $6, 2)`,
      [id, kind, slot, photo.bytes, photo.width, photo.height],
    );
  for (const business of world.businesses) {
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
    if (business.logo) await image(id, "logo", 0, await ctx.photo(business.logo));
    if (business.cover) await image(id, "cover", 0, await ctx.photo(business.cover));
    for (const [index, name] of (business.gallery ?? []).entries())
      await image(id, "gallery", index + 1, await ctx.photo(name));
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

/** Appointments with their events; the database's own triggers write the notifications. */
async function seedBookings(ctx) {
  for (const [index, booking] of world.bookings.entries()) {
    const business = ctx.business(booking.business);
    const serviceIndex = business.services.findIndex(([name]) => name === booking.service);
    if (serviceIndex < 0) throw new Error(`proba_service_unknown:${booking.service}`);
    const [serviceName, minutes, price] = business.services[serviceIndex];
    const id = probaUuid(`termin:${index}`);
    const owner = ctx.account(business.owner);
    const customer = ctx.account(booking.customer);
    const local = `${probaDay(booking.day)} ${String(booking.hour).padStart(2, "0")}:${String(booking.minute ?? 0).padStart(2, "0")}:00`;
    const waiting = booking.steps.at(-1)[1] === "requested";
    const { rows } = await ctx.q(
      `INSERT INTO booking_entry (id, business_id, business_owner_user_id, business_title,
         customer_user_id, created_by_user_id, kind, status, service_id, service_name,
         duration_minutes, price_minor, timezone, starts_at, ends_at, client_name, client_email,
         version, created_at, updated_at)
       SELECT $1, $2, $3, $4, $5, $5, 'customer', $6, $7, $8, $9::int, $10, $11, at.starts,
         at.starts + make_interval(mins => $9::int), $12, $13, $14, at.made, at.made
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
        world.accounts[booking.customer].name,
        world.accounts[booking.customer].email,
        booking.steps.length,
        local,
        waiting,
        3 + index * 2,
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
          probaUuid(`termin:${index}:${version}`),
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
}

async function seedThreads(ctx) {
  for (const [index, thread] of world.threads.entries()) {
    const id = probaUuid(`razgovor:${index}`);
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
    for (const [position, [sender, body]] of thread.messages.entries()) {
      const sequence = position + 1;
      const hoursAgo = (thread.messages.length - position) * 3 - 2 + index;
      await ctx.q(
        "UPDATE message_thread SET latest_sequence = $2, updated_at = now() - make_interval(hours => $3) WHERE id = $1",
        [id, sequence, hoursAgo],
      );
      await ctx.q(
        `INSERT INTO message_message (id, thread_id, sender_user_id, sequence, body, created_at)
         VALUES ($1, $2, $3, $4, $5, now() - make_interval(hours => $6))`,
        [
          probaUuid(`poruka:${index}:${sequence}`),
          id,
          ctx.account(sender),
          sequence,
          body,
          hoursAgo,
        ],
      );
      // Whoever wrote has read everything up to her own message.
      await ctx.q(
        "UPDATE message_thread_member SET read_sequence = $3 WHERE thread_id = $1 AND user_id = $2",
        [id, ctx.account(sender), sequence],
      );
    }
  }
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

async function seedQueues(ctx) {
  for (const request of world.supportRequests)
    await ctx.q(
      `INSERT INTO support_request (id, actor_id, subject, reference, details, created_at)
       VALUES ($1, $2, $3, $4, $5, now() - make_interval(hours => $6))`,
      [
        probaUuid(`podrska:${request.key}`),
        ctx.account(request.actor),
        request.subject,
        request.subject === "warning"
          ? probaUuid(`opomena:${request.warning}`)
          : `ostalo--${probaUuid(`podrska:${request.key}:tema`)}`,
        request.details,
        request.hours,
      ],
    );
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

async function begin(client) {
  await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
  await client.query("SET LOCAL lock_timeout = '10s'");
  await client.query("SET LOCAL statement_timeout = '120s'");
  await client.query("SELECT pg_advisory_xact_lock($1, $2)", [4278345, 7]);
}

async function seeded(client) {
  const { rows } = await client.query("SELECT 1 FROM platform_settings WHERE key = $1", [
    probaMarkerKey,
  ]);
  return rows.length > 0;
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
 * write when the database was filled before, or `{ status: "seeded", ...counts }`.
 */
export async function seedProba({ client, env = process.env, directory = defaultDirectory }) {
  const refusal = probaSeedRefusal(env);
  if (refusal) return { status: "refused", reason: refusal };
  await begin(client);
  try {
    if (await seeded(client)) {
      await client.query("ROLLBACK");
      return { status: "already" };
    }
    const existing = await client.query("SELECT count(*)::int AS count FROM auth_user");
    if (existing.rows[0].count > 0) {
      await client.query("ROLLBACK");
      return { status: "refused", reason: "foreign_accounts" };
    }
    const ctx = context(client, directory);
    await seedAccounts(ctx, env.AHIBIZZ_PROBA_PASSWORD);
    await seedBusinesses(ctx, await seedCategories(ctx));
    await seedReviews(ctx);
    await seedBookings(ctx);
    await seedThreads(ctx);
    await seedPeople(ctx);
    await seedModeration(ctx);
    await seedQueues(ctx);
    await seedSponsored(ctx);
    await seedReels(ctx);
    const counts = {
      accounts: Object.keys(world.accounts).length,
      businesses: world.businesses.length,
    };
    await client.query("INSERT INTO platform_settings (key, value) VALUES ($1, $2::jsonb)", [
      probaMarkerKey,
      JSON.stringify({ seededAt: new Date().toISOString(), ...counts }),
    ]);
    await client.query("COMMIT");
    return { status: "seeded", ...counts };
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
