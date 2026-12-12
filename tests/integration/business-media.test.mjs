import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { loadMigrations, runMigrations } from "../../scripts/migrate.mjs";
import { COMMUNITY_RULES_VERSION } from "../../src/lib/community-rules.ts";
import { integrationConfiguration } from "./postgres.test.mjs";

const baseURL = "https://business-media-ci.ahibizz.invalid";
const password = "BusinessMedia-only-fixture-password-824!";
const emails = [
  "owner@business-media-fixture.invalid",
  "member@business-media-fixture.invalid",
  "other@business-media-fixture.invalid",
];

async function outsideTables(pool, schema) {
  return (
    await pool.query(
      "SELECT schemaname, tablename FROM pg_catalog.pg_tables WHERE schemaname !~ '^pg_' AND schemaname <> 'information_schema' AND schemaname <> $1 ORDER BY schemaname, tablename",
      [schema],
    )
  ).rows;
}

async function waitForTwoLockWaiters(pool, applicationName, expected = 2) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const count = (
      await pool.query(
        "SELECT count(*)::integer AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name = $1 AND wait_event_type = 'Lock'",
        [applicationName],
      )
    ).rows[0].n;
    if (count >= expected) return;
    await delay(20);
  }
  throw new Error("Both directory creates must reach the held actor lock.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test("real isolated business images, shared CAS, moderation, authority and HTTP", {
    timeout: 120000,
  }, async (t) => {
    const configuration = integrationConfiguration(process.env);
    const suffix = randomBytes(10).toString("hex");
    const schema = `ci_business_media_${suffix}`;
    assert.match(schema, /^ci_business_media_[a-f0-9]{20}$/);
    const applicationName = `business-media-ci-${suffix}`;
    const { Pool } = await import("pg");
    const administration = new Pool({ ...configuration, max: 1 });
    administration.on("error", () => {});
    let pool;
    let created = false;
    const originalFetch = globalThis.fetch;
    let outboundAttempts = 0;
    try {
      assert.deepEqual(
        (await administration.query("SELECT current_database() AS db, current_user AS role")).rows,
        [{ db: "ahibizz_ci", role: "ahibizz_ci" }],
      );
      assert.equal(
        (
          await administration.query(
            "SELECT count(*)::integer AS n FROM pg_namespace WHERE nspname = $1",
            [schema],
          )
        ).rows[0].n,
        0,
      );
      const outside = await outsideTables(administration, schema);
      await administration.query(`CREATE SCHEMA "${schema}"`);
      created = true;
      pool = new Pool({
        ...configuration,
        options: `-c search_path=${schema}`,
        application_name: applicationName,
      });
      pool.on("error", () => {});
      assert.equal((await pool.query("SELECT current_schema() AS name")).rows[0].name, schema);
      const migrations = await loadMigrations();
      assert.deepEqual(
        migrations.map((row) => row.version),
        [
          "0001_platform.sql",
          "0002_auth.sql",
          "0003_account_management.sql",
          "0004_directory.sql",
          "0005_booking.sql",
          "0006_personal_profiles.sql",
          "0007_people_connections.sql",
          "0008_business_media.sql",
          "0009_messaging.sql",
          "0010_billing.sql",
          "0011_business_details.sql",
          "0012_business_reviews.sql",
          "0013_business_favorites.sql",
          "0014_business_ownership.sql",
          "0015_profile_verification.sql",
          "0016_vehicle_rentals.sql",
          "0017_accommodation.sql",
          "0018_directory_revisions.sql",
          "0019_account_approval_email.sql",
          "0020_push_devices.sql",
          "0021_paypal_checkout.sql",
          "0022_dodo_test_checkout.sql",
          "0023_sandbox_package_contracts.sql",
          "0024_sandbox_subscription_settlement_hold.sql",
          "0025_support_requests.sql",
          "0026_community_rules.sql",
          "0027_live_package_contracts.sql",
          "0028_marketing_offers.sql",
          "0029_marketing_online_checkout.sql",
          "0030_production_orders.sql",
          "0031_directory_removal.sql",
          "0032_ahi_credit_wallet.sql",
          "0033_wallet_category_promotion.sql",
          "0034_wallet_package_periods.sql",
          "0035_marketing_campaign_briefs.sql",
          "0036_ad_delivery.sql",
          "0037_ad_rate_card.sql",
          "0038_marketing_ad_asset.sql",
          "0039_ad_audience_preferences.sql",
          "0040_ad_audience_sample.sql",
          "0041_ad_geo_schedule.sql",
          "0042_ad_sample_devices.sql",
          "0043_people_blocks.sql",
          "0044_business_reels.sql",
          "0045_content_hub.sql",
          "0046_saved_searches.sql",
          "0047_paid_business_reels.sql",
          "0048_account_activity.sql",
          "0049_reel_engagement.sql",
          "0050_reel_reports.sql",
          "0051_account_erasure.sql",
          "0052_bank_credit_topups.sql",
          "0053_production_credit_purchases.sql",
          "0054_promotions.sql",
          "0055_reel_lifetime.sql",
          "0056_business_content_erasure.sql",
          "0057_drop_paypal_archive.sql",
          "0058_account_packages.sql",
          "0059_administration_account.sql",
          "0060_view_counts.sql",
          "0061_business_menu.sql",
          "0062_privacy_and_notification_choices.sql",
          "0063_business_analytics.sql",
          "0064_attempt_limits.sql",
          "0065_review_replies.sql",
          "0066_sisters_benefits.sql",
          "0067_investor_applications.sql",
          "0068_preregistrations.sql",
          "0069_opening_mail.sql",
          "0070_unit_limits_by_package.sql",
          "0071_warnings_and_inspection.sql",
          "0072_review_trust.sql",
          "0073_member_number.sql",
          "0074_home_rows.sql",
          "0075_home_featured.sql",
          "0076_category_taxonomy.sql",
          "0077_account_notice_mail.sql",
          "0078_preregistration_publish.sql",
          "0079_dodo_memberships.sql",
          "0080_preregistration_public_profiles.sql",
          "0081_native_push_devices.sql",
          "0082_connection_notifications.sql",
          "0083_review_any_length.sql",
          "0084_ahi_credits.sql",
          "0085_sponsored_credits.sql",
          "0086_sponsored_notice_mail.sql",
          "0087_social_posts.sql",
          "0088_social_post_notice.sql",
          "0089_business_subcategories.sql",
          "0090_landing_images.sql",
          "0091_business_price_9990.sql",
          "0092_saved_lists.sql",
          "0093_gallery_order.sql",
          "0094_stay_guests.sql",
          "0095_stay_rules.sql",
          "0096_message_images.sql",
          "0097_app_news.sql",
          "0098_reported_conversation_views.sql",
          "0099_reported_conversation_until_deleted.sql",
        ],
      );
      assert.deepEqual(await runMigrations({ pool, migrations }), {
        applied: migrations.map((row) => row.version),
      });
      assert.deepEqual(await runMigrations({ pool, migrations }), { applied: [] });
      for (const table of [
        "auth_user",
        "directory_business",
        "directory_moderation_audit",
        "directory_create_commands",
      ]) {
        assert.equal(
          (await pool.query(`SELECT count(*)::integer AS n FROM ${table}`)).rows[0].n,
          0,
        );
      }
      globalThis.fetch = async () => {
        outboundAttempts++;
        throw new Error("External HTTP is forbidden in directory acceptance.");
      };
      const {
        createAuthService,
        createAccountService,
        bootstrapInitialOwner,
        readCurrentAuthUser,
      } = await import("../../src/server/auth/index.ts");
      const { createAuthHttpHandler } = await import("../../src/server/auth-http.ts");
      const captured = new Map();
      const auth = createAuthService({
        pool,
        baseURL,
        production: true,
        secret: `business-media-fixture-${randomBytes(32).toString("hex")}`,
        sendEmail: async (message) => {
          assert.ok(emails.includes(message.to));
          assert.equal(message.kind, "verification");
          assert.equal(new URL(message.url).origin, baseURL);
          assert.equal(captured.has(message.to), false);
          captured.set(message.to, message);
        },
      });
      const authHttp = createAuthHttpHandler({
        auth,
        baseURL,
        readUser: (id) => readCurrentAuthUser(pool, id),
      });
      async function authRequest(method, route, body) {
        const headers = new Headers({
          origin: baseURL,
          "user-agent": "Isolated directory acceptance",
        });
        if (body !== undefined) headers.set("content-type", "application/json");
        return authHttp(
          new Request(new URL(route, baseURL), {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
          }),
        );
      }
      const actors = [];
      for (const [index, email] of emails.entries()) {
        assert.equal(
          (
            await authRequest("POST", "/api/auth/sign-up/email", {
              name: `Fixture ${index}`,
              email,
              password,
              rulesVersion: COMMUNITY_RULES_VERSION,
            })
          ).status,
          200,
        );
        const verify = await authRequest("GET", captured.get(email).url);
        assert.ok([200, 302].includes(verify.status));
        if (index === 0) await bootstrapInitialOwner(pool, email);
        else
          assert.equal(
            (
              await pool.query("UPDATE auth_user SET approval = 'approved' WHERE email = $1", [
                email,
              ])
            ).rowCount,
            1,
          );
        const signed = await authRequest("POST", "/api/auth/sign-in/email", { email, password });
        assert.equal(signed.status, 200);
        const cookie = signed.headers
          .getSetCookie()
          .map((line) => line.split(";", 1)[0])
          .join("; ");
        assert.ok(cookie);
        const headers = new Headers({ origin: baseURL, cookie });
        const session = await auth.api.getSession({ headers });
        assert.equal(session.user.email, email);
        actors.push({ headers, user: session.user });
      }
      assert.equal(captured.size, 3);
      assert.equal(
        (await pool.query("SELECT count(*)::integer AS n FROM auth_session")).rows[0].n,
        3,
      );
      const [owner, member, other] = actors;
      const { createDirectoryService } = await import("../../src/server/directory/index.ts");
      const accounts = createAccountService({ auth, pool });
      const directory = createDirectoryService({ accounts, auth, pool });
      const { createBusinessMediaService, BusinessMediaAccessError } = await import(
        "../../src/server/business-media/index.ts"
      );
      const media = createBusinessMediaService({ accounts, auth, pool });
      const sharp = (await import("sharp")).default;
      const image = await sharp({
        create: {
          width: 80,
          height: 120,
          channels: 4,
          background: { r: 18, g: 42, b: 61, alpha: 0.8 },
        },
      })
        .png()
        .toBuffer();
      const replacement = await sharp({
        create: { width: 120, height: 80, channels: 3, background: "#ba9440" },
      })
        .jpeg()
        .toBuffer();
      const deny = (action, status, code) =>
        assert.rejects(
          action,
          (error) =>
            (error instanceof BusinessMediaAccessError || error.name === "Error") &&
            error.status === status &&
            (!code || error.code === code),
        );
      const category = await directory.createCategory(owner.headers, {
        name: "Isolated media category",
        slug: "isolated-media-category",
      });
      // Review and publishing need a point on the map.
      const mapPoint = { latitude: 44.5384, longitude: 18.6671 };
      let memberBusiness = await directory.create(
        member.headers,
        { title: "Isolated member media business", categoryId: category.id, ...mapPoint },
        randomUUID(),
      );
      let ownerBusiness = await directory.create(
        owner.headers,
        { title: "Isolated owner media business", categoryId: category.id, ...mapPoint },
        randomUUID(),
      );
      const logoKey = randomUUID();
      let logoReceipt;
      const readMember = () => directory.readOwn(member.headers, memberBusiness.id);
      const counts = async () =>
        (
          await pool.query(
            "SELECT (SELECT count(*)::integer FROM directory_business_media_command) AS commands,(SELECT count(*)::integer FROM directory_business_media_event) AS events",
          )
        ).rows[0];
      await t.test(
        "empty manifests do not write; only current owner or administrator can read private media",
        async () => {
          const before = await counts();
          assert.deepEqual(await media.readOwn(member.headers, memberBusiness.id), {
            businessId: memberBusiness.id,
            businessVersion: 1,
            status: "draft",
            logo: null,
            cover: null,
            gallery: [],
          });
          assert.deepEqual((await readMember()).media, { logo: null, cover: null, gallery: [] });
          await deny(
            () => media.readOwn(other.headers, memberBusiness.id),
            404,
            "BUSINESS_NOT_FOUND",
          );
          await deny(() => media.readOwn(new Headers(), memberBusiness.id), 401);
          await deny(() => media.readPublic(memberBusiness.id), 404, "BUSINESS_NOT_FOUND");
          assert.equal(await media.readPublicImage(memberBusiness.id, "logo", 0, 1), null);
          assert.deepEqual(await counts(), before);
        },
      );
      await t.test(
        "expected actor binds private manifests, pixels and mutations before administrator access",
        async () => {
          const before = await counts();
          const matched = new Headers(owner.headers);
          matched.set("X-AhiBizz-Account-ID", owner.user.id);
          const changed = new Headers(owner.headers);
          changed.set("X-AhiBizz-Account-ID", member.user.id);
          const invalid = new Headers(owner.headers);
          invalid.set("X-AhiBizz-Account-ID", "invalid actor");
          assert.deepEqual(
            await media.readOwn(matched, memberBusiness.id),
            await media.readOwn(owner.headers, memberBusiness.id),
          );
          await deny(
            () => media.readOwn(changed, memberBusiness.id),
            401,
            "ACCOUNT_IDENTITY_CHANGED",
          );
          await deny(
            () => media.readOwnImage(changed, memberBusiness.id, "logo", 0, 1),
            401,
            "ACCOUNT_IDENTITY_CHANGED",
          );
          await deny(
            () =>
              media.save(
                changed,
                memberBusiness.id,
                "logo",
                0,
                { expectedVersion: 1, bytes: image },
                randomUUID(),
              ),
            401,
            "ACCOUNT_IDENTITY_CHANGED",
          );
          await deny(
            () =>
              media.remove(
                changed,
                memberBusiness.id,
                "logo",
                0,
                { expectedVersion: 1 },
                randomUUID(),
              ),
            401,
            "ACCOUNT_IDENTITY_CHANGED",
          );
          await deny(
            () => media.readOwn(invalid, memberBusiness.id),
            400,
            "INVALID_BUSINESS_MEDIA_INPUT",
          );
          assert.deepEqual(await counts(), before);
          assert.equal((await readMember()).version, 1);
        },
      );
      await t.test(
        "actual logo bytes normalize, increment the shared business version and stay private before publication",
        async () => {
          logoReceipt = await media.save(
            member.headers,
            memberBusiness.id,
            "logo",
            0,
            { expectedVersion: 1, bytes: image },
            logoKey,
          );
          assert.deepEqual(logoReceipt, {
            businessId: memberBusiness.id,
            businessVersion: 2,
            status: "draft",
            kind: "logo",
            slot: 0,
            mediaVersion: 2,
          });
          const current = await media.readOwn(member.headers, memberBusiness.id);
          assert.deepEqual(current.logo, {
            kind: "logo",
            slot: 0,
            version: 2,
            width: 512,
            height: 512,
          });
          assert.deepEqual((await readMember()).media.logo, current.logo);
          const saved = await media.readOwnImage(member.headers, memberBusiness.id, "logo", 0, 2),
            meta = await sharp(saved.bytes).metadata();
          assert.equal(saved.mime, "image/webp");
          assert.equal(meta.format, "webp");
          assert.equal(meta.width, 512);
          assert.equal(meta.height, 512);
          assert.equal(meta.exif, undefined);
          assert.ok(saved.bytes.length <= 1048576);
          assert.equal(
            await media.readOwnImage(member.headers, memberBusiness.id, "logo", 0, 1),
            null,
          );
          assert.equal(await media.readPublicImage(memberBusiness.id, "logo", 0, 2), null);
        },
      );
      await t.test(
        "same-actor image receipt replay succeeds while another expected actor cannot recover it",
        async () => {
          const before = await counts();
          const matched = new Headers(member.headers);
          matched.set("X-AhiBizz-Account-ID", member.user.id);
          const changed = new Headers(member.headers);
          changed.set("X-AhiBizz-Account-ID", other.user.id);
          await deny(
            () =>
              media.save(
                changed,
                memberBusiness.id,
                "logo",
                0,
                { expectedVersion: 1, bytes: image },
                logoKey,
              ),
            401,
            "ACCOUNT_IDENTITY_CHANGED",
          );
          assert.deepEqual(
            await media.save(
              matched,
              memberBusiness.id,
              "logo",
              0,
              { expectedVersion: 1, bytes: image },
              logoKey,
            ),
            logoReceipt,
          );
          assert.deepEqual(await counts(), before);
          assert.equal((await readMember()).version, 2);
        },
      );
      await t.test(
        "original bytes and command key replay once across later field edits, without resurrecting historical state",
        async () => {
          const before = await counts();
          assert.deepEqual(
            await media.save(
              member.headers,
              memberBusiness.id,
              "logo",
              0,
              { expectedVersion: 1, bytes: image },
              logoKey,
            ),
            logoReceipt,
          );
          assert.deepEqual(await counts(), before);
          memberBusiness = await directory.update(member.headers, memberBusiness.id, {
            title: "Edited through existing directory API",
            expectedVersion: 2,
          });
          assert.equal(memberBusiness.version, 3);
          assert.deepEqual(
            await media.save(
              member.headers,
              memberBusiness.id,
              "logo",
              0,
              { expectedVersion: 1, bytes: image },
              logoKey,
            ),
            logoReceipt,
          );
          assert.equal((await media.readOwn(member.headers, memberBusiness.id)).businessVersion, 3);
          await deny(
            () =>
              media.save(
                member.headers,
                memberBusiness.id,
                "logo",
                0,
                { expectedVersion: 1, bytes: replacement },
                logoKey,
              ),
            409,
            "IDEMPOTENCY_CONFLICT",
          );
          await deny(
            () =>
              media.save(
                member.headers,
                memberBusiness.id,
                "cover",
                0,
                { expectedVersion: 1, bytes: image },
                logoKey,
              ),
            409,
            "IDEMPOTENCY_CONFLICT",
          );
          await deny(
            () =>
              media.save(
                member.headers,
                memberBusiness.id,
                "logo",
                0,
                { expectedVersion: 1, bytes: image },
                randomUUID(),
              ),
            409,
            "VERSION_CONFLICT",
          );
          assert.deepEqual(await counts(), before);
        },
      );
      await t.test(
        "published projection includes safe image metadata without bytes, global version or owner fields",
        async () => {
          memberBusiness = await directory.publish(member.headers, memberBusiness.id, {
            expectedVersion: 3,
          });
          assert.equal(memberBusiness.status, "pending");
          memberBusiness = await directory.moderate(owner.headers, memberBusiness.id, {
            expectedVersion: memberBusiness.version,
            status: "published",
          });
          const publicMedia = await media.readPublic(memberBusiness.id);
          assert.deepEqual(Object.keys(publicMedia).sort(), [
            "businessId",
            "cover",
            "gallery",
            "logo",
          ]);
          assert.equal(publicMedia.logo.version, 2);
          assert.ok(await media.readPublicImage(memberBusiness.id, "logo", 0, 2));
          const publicBusiness = await directory.readPublic(memberBusiness.id);
          assert.deepEqual(publicBusiness.media, {
            logo: publicMedia.logo,
            cover: null,
            gallery: [],
          });
          const list = await directory.listPublic();
          assert.deepEqual(
            list.items.find((row) => row.id === memberBusiness.id).media,
            publicBusiness.media,
          );
          for (const field of ["bytes", "ownerId", "businessVersion", "status", "input_sha256"])
            assert.equal(Object.hasOwn(publicMedia, field), false);
        },
      );
      await t.test(
        "member photos stay private until reviewed while approved photos remain visible",
        async () => {
          const saved = await media.save(
            member.headers,
            memberBusiness.id,
            "gallery",
            1,
            { expectedVersion: memberBusiness.version, bytes: image },
            randomUUID(),
          );
          assert.equal(saved.status, "published");
          assert.ok(await media.readPublicImage(memberBusiness.id, "logo", 0, 2));
          assert.equal((await media.readPublic(memberBusiness.id)).gallery.length, 0);
          for (const reviewer of [member, owner]) {
            const privateImages = await media.readOwn(reviewer.headers, memberBusiness.id);
            assert.equal(privateImages.pendingMedia, true);
            assert.equal(privateImages.gallery[0].version, saved.mediaVersion);
            assert.deepEqual(privateImages.approvedMedia.gallery, []);
            assert.equal(privateImages.approvedMedia.logo.version, 2);
            assert.ok(
              await media.readOwnImage(
                reviewer.headers,
                memberBusiness.id,
                "gallery",
                1,
                saved.mediaVersion,
              ),
            );
          }
          assert.equal(
            await media.readPublicImage(memberBusiness.id, "gallery", 1, saved.mediaVersion),
            null,
          );
          memberBusiness = await directory.moderate(owner.headers, memberBusiness.id, {
            expectedVersion: saved.businessVersion,
            status: "approve-changes",
          });
          const approved = await media.readPublic(memberBusiness.id);
          assert.equal(approved.gallery[0].version, memberBusiness.version);
          assert.ok(
            await media.readPublicImage(memberBusiness.id, "gallery", 1, memberBusiness.version),
          );
          const removed = await media.remove(
            member.headers,
            memberBusiness.id,
            "gallery",
            1,
            { expectedVersion: memberBusiness.version },
            randomUUID(),
          );
          assert.equal((await media.readOwn(member.headers, memberBusiness.id)).gallery.length, 0);
          assert.deepEqual(
            (await media.readOwn(member.headers, memberBusiness.id)).approvedMedia.gallery,
            approved.gallery,
          );
          assert.equal((await media.readPublic(memberBusiness.id)).gallery.length, 1);
          assert.ok(
            await media.readOwnImage(
              member.headers,
              memberBusiness.id,
              "gallery",
              1,
              approved.gallery[0].version,
            ),
          );
          await deny(
            () =>
              media.readOwnImage(
                other.headers,
                memberBusiness.id,
                "gallery",
                1,
                approved.gallery[0].version,
              ),
            404,
          );
          memberBusiness = await directory.moderate(owner.headers, memberBusiness.id, {
            expectedVersion: removed.businessVersion,
            status: "reject-changes",
            reason: "Zadržati fotografiju",
          });
          assert.equal((await media.readOwn(member.headers, memberBusiness.id)).gallery.length, 1);
          const admin = await media.save(
            owner.headers,
            memberBusiness.id,
            "cover",
            0,
            { expectedVersion: memberBusiness.version, bytes: replacement },
            randomUUID(),
          );
          assert.equal(admin.status, "published");
          assert.ok(await media.readPublicImage(memberBusiness.id, "cover", 0, admin.mediaVersion));
          memberBusiness = await readMember();
          const draft = await media.save(
            owner.headers,
            ownerBusiness.id,
            "logo",
            0,
            { expectedVersion: 1, bytes: image },
            randomUUID(),
          );
          assert.equal(draft.status, "draft");
          ownerBusiness = await directory.readOwn(owner.headers, ownerBusiness.id);
        },
      );
      await t.test(
        "eight fixed gallery slots preserve aspect ratio and reject slot/kind overflow without mutation",
        async () => {
          for (let slot = 2; slot <= 8; slot++) {
            const saved = await media.save(
              owner.headers,
              memberBusiness.id,
              "gallery",
              slot,
              { expectedVersion: memberBusiness.version, bytes: image },
              randomUUID(),
            );
            memberBusiness = await readMember();
            assert.equal(memberBusiness.version, saved.businessVersion);
          }
          const manifest = await media.readOwn(member.headers, memberBusiness.id);
          assert.equal(manifest.gallery.length, 8);
          assert.deepEqual(
            manifest.gallery.map((row) => row.slot),
            [1, 2, 3, 4, 5, 6, 7, 8],
          );
          assert.ok(manifest.gallery.every((row) => row.width === 80 && row.height === 120));
          const before = await counts();
          for (const [kind, slot] of [
            ["gallery", 0],
            ["gallery", 9],
            ["logo", 1],
            ["cover", 1],
            ["unknown", 0],
          ])
            await deny(
              () =>
                media.save(
                  owner.headers,
                  memberBusiness.id,
                  kind,
                  slot,
                  { expectedVersion: memberBusiness.version, bytes: image },
                  randomUUID(),
                ),
              400,
              "INVALID_BUSINESS_MEDIA_INPUT",
            );
          assert.deepEqual(await counts(), before);
        },
      );
      await t.test(
        "the owner's order of the gallery is validated, public at once and moves no photo from its place",
        async () => {
          const id = memberBusiness.id;
          const slots = (summary) => summary.gallery.map((row) => row.slot);
          const stored = async () =>
            (await pool.query("SELECT gallery_order FROM directory_business WHERE id=$1", [id]))
              .rows[0].gallery_order;
          const start = await media.readOwn(member.headers, id);
          let version = memberBusiness.version;
          assert.equal(start.businessVersion, version);
          assert.deepEqual(await stored(), [1, 2, 3, 4, 5, 6, 7, 8]);
          const before = await counts();
          const wanted = [8, 1, 2, 3, 4, 5, 6, 7];
          for (const order of [
            undefined,
            null,
            "8,1,2,3,4,5,6,7",
            [],
            [1, 1, 2, 3, 4, 5, 6, 7],
            [0, 1, 2, 3, 4, 5, 6, 7],
            [1, 2, 3, 4, 5, 6, 7, 9],
            [1, 2, 3, 4, 5, 6, 7, 8, 1],
            [1, 2, 3, 4, 5, 6, 7, "8"],
          ])
            await deny(
              () => media.reorder(member.headers, id, { expectedVersion: version, order }),
              400,
              "INVALID_BUSINESS_MEDIA_INPUT",
            );
          await deny(
            () =>
              media.reorder(member.headers, id, {
                expectedVersion: version,
                order: wanted,
                status: "published",
              }),
            400,
            "INVALID_BUSINESS_MEDIA_INPUT",
          );
          // A list that is not exactly this gallery, an older version and a stranger are refused.
          await deny(
            () =>
              media.reorder(member.headers, id, {
                expectedVersion: version,
                order: [1, 2, 3, 4, 5, 6, 7],
              }),
            409,
            "GALLERY_ORDER_MISMATCH",
          );
          await deny(
            () =>
              media.reorder(member.headers, id, { expectedVersion: version - 1, order: wanted }),
            409,
            "VERSION_CONFLICT",
          );
          await deny(
            () => media.reorder(other.headers, id, { expectedVersion: version, order: wanted }),
            404,
            "BUSINESS_NOT_FOUND",
          );
          await deny(
            () => media.reorder(new Headers(), id, { expectedVersion: version, order: wanted }),
            401,
          );
          const changed = new Headers(member.headers);
          changed.set("X-AhiBizz-Account-ID", other.user.id);
          await deny(
            () => media.reorder(changed, id, { expectedVersion: version, order: wanted }),
            401,
            "ACCOUNT_IDENTITY_CHANGED",
          );
          assert.equal((await readMember()).version, version);
          assert.deepEqual(await stored(), [1, 2, 3, 4, 5, 6, 7, 8]);
          assert.deepEqual(slots(await media.readPublic(id)), [1, 2, 3, 4, 5, 6, 7, 8]);

          // The member moves the last photo to the start of a published business: no review.
          const moved = await media.reorder(member.headers, id, {
            expectedVersion: version,
            order: wanted,
          });
          assert.equal(moved.businessVersion, ++version);
          assert.equal(moved.status, "published");
          assert.equal(moved.pendingMedia, undefined);
          assert.deepEqual(slots(moved), wanted);
          // Each photo is the same picture at the same place: only the sequence changed.
          assert.deepEqual(
            [...moved.gallery].sort((a, b) => a.slot - b.slot),
            start.gallery,
          );
          assert.deepEqual(slots(await media.readPublic(id)), wanted);
          assert.deepEqual(slots((await directory.readPublic(id)).media), wanted);
          assert.deepEqual(
            slots((await directory.listPublic()).items.find((row) => row.id === id).media),
            wanted,
          );
          assert.deepEqual(slots((await readMember()).media), wanted);
          assert.ok(await media.readPublicImage(id, "gallery", 8, moved.gallery[0].version));
          assert.deepEqual(await stored(), wanted);
          // An order is not a media command: nothing joins the upload receipts or their history.
          assert.deepEqual(await counts(), before);
          // The order the gallery already has is not a change.
          assert.equal(
            (await media.reorder(member.headers, id, { expectedVersion: version, order: wanted }))
              .businessVersion,
            version,
          );
          assert.equal((await readMember()).version, version);

          // The same write over HTTP, by the administration.
          const { createBusinessMediaHttpHandler } = await import(
            "../../src/server/business-media-http.ts"
          );
          const http = createBusinessMediaHttpHandler({ service: media, baseURL });
          const put = (expected, order) => {
            const headers = new Headers(owner.headers);
            headers.set("content-type", "application/json");
            headers.set("if-match", `"${expected}"`);
            return http(
              new Request(`${baseURL}/api/business-media/mine/${id}/order`, {
                method: "PUT",
                headers,
                body: JSON.stringify({ order }),
              }),
            );
          };
          const byAdministration = [8, 7, 1, 2, 3, 4, 5, 6];
          const stale = await put(version - 1, byAdministration);
          assert.equal(stale.status, 409);
          assert.deepEqual(await stale.json(), { code: "VERSION_CONFLICT" });
          const sent = await put(version, byAdministration);
          assert.equal(sent.status, 200);
          const reply = (await sent.json()).manifest;
          assert.equal(reply.businessVersion, ++version);
          assert.deepEqual(slots(reply), byAdministration);
          assert.deepEqual(slots(await media.readPublic(id)), byAdministration);

          // Two windows with the same version: one order is kept, the other is told to reload.
          const gate = await pool.connect();
          let outcomes;
          try {
            await gate.query("BEGIN");
            await gate.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [member.user.id]);
            const running = Promise.allSettled([
              media.reorder(member.headers, id, {
                expectedVersion: version,
                order: [1, 2, 3, 4, 5, 6, 7, 8],
              }),
              media.reorder(member.headers, id, {
                expectedVersion: version,
                order: [2, 1, 3, 4, 5, 6, 7, 8],
              }),
            ]);
            await waitForTwoLockWaiters(pool, applicationName);
            await gate.query("COMMIT");
            outcomes = await running;
          } finally {
            await gate.query("ROLLBACK").catch(() => {});
            gate.release();
          }
          assert.equal(outcomes.filter((row) => row.status === "fulfilled").length, 1);
          assert.equal(
            outcomes.filter(
              (row) =>
                row.status === "rejected" &&
                row.reason.status === 409 &&
                row.reason.code === "VERSION_CONFLICT",
            ).length,
            1,
          );
          const kept = slots(outcomes.find((row) => row.status === "fulfilled").value);
          assert.equal((await readMember()).version, ++version);
          assert.deepEqual(slots(await media.readPublic(id)), kept);

          // A member's removal waits for review: the photo stays public and keeps its turn until
          // the member arranges what they still see; then it follows the arranged ones.
          const removed = await media.remove(
            member.headers,
            id,
            "gallery",
            2,
            { expectedVersion: version },
            randomUUID(),
          );
          version = removed.businessVersion;
          const seen = kept.filter((slot) => slot !== 2);
          assert.deepEqual(slots(await media.readOwn(member.headers, id)), seen);
          assert.deepEqual(slots(await media.readPublic(id)), kept);
          await deny(
            () => media.reorder(member.headers, id, { expectedVersion: version, order: kept }),
            409,
            "GALLERY_ORDER_MISMATCH",
          );
          const arranged = [...seen].reverse();
          const waiting = await media.reorder(member.headers, id, {
            expectedVersion: version,
            order: arranged,
          });
          assert.equal(waiting.businessVersion, ++version);
          assert.equal(waiting.pendingMedia, true);
          assert.deepEqual(slots(waiting), arranged);
          assert.deepEqual(slots(waiting.approvedMedia), [...arranged, 2]);
          assert.deepEqual(slots(await media.readPublic(id)), [...arranged, 2]);
          memberBusiness = await directory.moderate(owner.headers, id, {
            expectedVersion: version,
            status: "approve-changes",
          });
          version = memberBusiness.version;
          assert.deepEqual(slots(await media.readPublic(id)), arranged);

          // A new photo goes to the end, also into the place that was just emptied; the member
          // may put it first before it is approved, and the public sees it there only afterwards.
          const added = await media.save(
            member.headers,
            id,
            "gallery",
            2,
            { expectedVersion: version, bytes: image },
            randomUUID(),
          );
          version = added.businessVersion;
          assert.deepEqual(slots(await media.readOwn(member.headers, id)), [...arranged, 2]);
          assert.deepEqual(slots(await media.readPublic(id)), arranged);
          const first = await media.reorder(member.headers, id, {
            expectedVersion: version,
            order: [2, ...arranged],
          });
          assert.equal(first.businessVersion, ++version);
          assert.deepEqual(slots(first), [2, ...arranged]);
          assert.deepEqual(slots(await media.readPublic(id)), arranged);
          assert.equal(await media.readPublicImage(id, "gallery", 2, added.mediaVersion), null);
          memberBusiness = await directory.moderate(owner.headers, id, {
            expectedVersion: version,
            status: "approve-changes",
          });
          version = memberBusiness.version;
          assert.deepEqual(slots(await media.readPublic(id)), [2, ...arranged]);

          // A photo removed at once leaves the order without a gap; the next one put in its
          // place starts at the end, and replacing a photo keeps its turn.
          const gone = await media.remove(
            owner.headers,
            id,
            "gallery",
            2,
            { expectedVersion: version },
            randomUUID(),
          );
          version = gone.businessVersion;
          assert.deepEqual(await stored(), arranged);
          assert.deepEqual(slots(await media.readPublic(id)), arranged);
          const back = await media.save(
            owner.headers,
            id,
            "gallery",
            2,
            { expectedVersion: version, bytes: image },
            randomUUID(),
          );
          version = back.businessVersion;
          assert.deepEqual(await stored(), [...arranged, 2]);
          const replaced = await media.save(
            owner.headers,
            id,
            "gallery",
            arranged[0],
            { expectedVersion: version, bytes: replacement },
            randomUUID(),
          );
          version = replaced.businessVersion;
          assert.deepEqual(await stored(), [...arranged, 2]);
          assert.deepEqual(slots(await media.readOwn(member.headers, id)), [...arranged, 2]);
          assert.deepEqual(slots(await media.readPublic(id)), [...arranged, 2]);

          // The database itself refuses a list that is not an order of places.
          for (const invalid of ["{1,1}", "{0}", "{9}", "{1,2,3,4,5,6,7,8,1}", "{{1,2},{3,4}}"])
            await assert.rejects(
              pool.query("UPDATE directory_business SET gallery_order=$2::integer[] WHERE id=$1", [
                id,
                invalid,
              ]),
              { code: "23514" },
              invalid,
            );
          memberBusiness = await readMember();
          assert.equal(memberBusiness.version, version);
          assert.equal(memberBusiness.status, "published");
        },
      );
      await t.test(
        "deletion and replay release only the chosen slot, while stale public URLs immediately stop returning bytes",
        async () => {
          const key = randomUUID(),
            beforeVersion = memberBusiness.version;
          const result = await media.remove(
            owner.headers,
            memberBusiness.id,
            "logo",
            0,
            { expectedVersion: beforeVersion },
            key,
          );
          assert.equal(result.mediaVersion, null);
          assert.equal(result.businessVersion, beforeVersion + 1);
          assert.equal(await media.readPublicImage(memberBusiness.id, "logo", 0, 2), null);
          assert.equal((await media.readPublic(memberBusiness.id)).logo, null);
          const before = await counts();
          assert.deepEqual(
            await media.remove(
              owner.headers,
              memberBusiness.id,
              "logo",
              0,
              { expectedVersion: beforeVersion },
              key,
            ),
            result,
          );
          assert.deepEqual(await counts(), before);
          await deny(
            () =>
              media.remove(
                owner.headers,
                memberBusiness.id,
                "logo",
                0,
                { expectedVersion: result.businessVersion },
                randomUUID(),
              ),
            404,
            "MEDIA_NOT_FOUND",
          );
          assert.deepEqual(
            await media.save(
              member.headers,
              memberBusiness.id,
              "logo",
              0,
              { expectedVersion: 1, bytes: image },
              logoKey,
            ),
            logoReceipt,
          );
          assert.equal((await media.readPublic(memberBusiness.id)).logo, null);
          memberBusiness = await readMember();
        },
      );
      await t.test(
        "existing field mutation and media mutation share one version under concurrent writes",
        async () => {
          const before = await directory.readOwn(owner.headers, ownerBusiness.id),
            gate = await pool.connect();
          let outcomes;
          try {
            await gate.query("BEGIN");
            await gate.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [owner.user.id]);
            const running = Promise.allSettled([
              directory.update(owner.headers, before.id, {
                title: "One race winner",
                expectedVersion: before.version,
              }),
              media.save(
                owner.headers,
                before.id,
                "gallery",
                1,
                { expectedVersion: before.version, bytes: image },
                randomUUID(),
              ),
            ]);
            await waitForTwoLockWaiters(pool, applicationName);
            await gate.query("COMMIT");
            outcomes = await running;
          } finally {
            await gate.query("ROLLBACK").catch(() => {});
            gate.release();
          }
          assert.equal(outcomes.filter((row) => row.status === "fulfilled").length, 1);
          assert.equal(
            outcomes.filter(
              (row) =>
                row.status === "rejected" &&
                row.reason.status === 409 &&
                row.reason.code === "VERSION_CONFLICT",
            ).length,
            1,
          );
          ownerBusiness = await directory.readOwn(owner.headers, before.id);
          assert.equal(ownerBusiness.version, before.version + 1);
        },
      );
      await t.test(
        "concurrent identical upload keys commit one version and one append-only event",
        async () => {
          const before = await directory.readOwn(owner.headers, ownerBusiness.id),
            key = randomUUID(),
            eventsBefore = await counts();
          const results = await Promise.all(
            [0, 1].map(() =>
              media.save(
                owner.headers,
                before.id,
                "cover",
                0,
                { expectedVersion: before.version, bytes: image },
                key,
              ),
            ),
          );
          assert.deepEqual(results[0], results[1]);
          assert.equal(results[0].businessVersion, before.version + 1);
          const after = await counts();
          assert.equal(after.commands, eventsBefore.commands + 1);
          assert.equal(after.events, eventsBefore.events + 1);
          ownerBusiness = await directory.readOwn(owner.headers, before.id);
        },
      );
      await t.test(
        "eligibility changes revoke public pixels and preserve administrator private review",
        async () => {
          const cover = (await media.readPublic(memberBusiness.id)).cover;
          await pool.query("UPDATE auth_user SET approval='suspended' WHERE id=$1", [
            member.user.id,
          ]);
          try {
            await deny(() => media.readPublic(memberBusiness.id), 404, "BUSINESS_NOT_FOUND");
            assert.equal(
              await media.readPublicImage(memberBusiness.id, "cover", 0, cover.version),
              null,
            );
            await deny(() => media.readOwn(member.headers, memberBusiness.id), 403);
            assert.equal(
              (await media.readOwn(owner.headers, memberBusiness.id)).businessId,
              memberBusiness.id,
            );
          } finally {
            await pool.query("UPDATE auth_user SET approval='approved' WHERE id=$1", [
              member.user.id,
            ]);
          }
        },
      );
      await t.test(
        "sessions expiring while both mutation paths wait on authority cannot write",
        async () => {
          const business = await directory.create(
            other.headers,
            { title: "Expiry-only fixture", categoryId: category.id },
            randomUUID(),
          );
          const sessions = (
            await pool.query('SELECT id,"expiresAt" FROM auth_session WHERE "userId"=$1', [
              other.user.id,
            ])
          ).rows;
          const before = await counts(),
            gate = await pool.connect();
          let outcomes;
          try {
            await gate.query("BEGIN");
            await gate.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [other.user.id]);
            const running = Promise.allSettled([
              directory.update(other.headers, business.id, {
                title: "Must not be written after expiry",
                expectedVersion: 1,
              }),
              media.save(
                other.headers,
                business.id,
                "logo",
                0,
                { expectedVersion: 1, bytes: image },
                randomUUID(),
              ),
            ]);
            await waitForTwoLockWaiters(pool, applicationName);
            await gate.query(
              'UPDATE auth_session SET "expiresAt"=clock_timestamp()+interval \'100 milliseconds\' WHERE "userId"=$1',
              [other.user.id],
            );
            await delay(175);
            await gate.query("COMMIT");
            outcomes = await running;
            assert.equal(
              outcomes.filter(
                (row) =>
                  row.status === "rejected" &&
                  row.reason.status === 401 &&
                  row.reason.code === "AUTHENTICATION_REQUIRED",
              ).length,
              2,
            );
            assert.equal((await directory.readOwn(owner.headers, business.id)).version, 1);
            assert.equal((await media.readOwn(owner.headers, business.id)).logo, null);
            assert.deepEqual(await counts(), before);
          } finally {
            await gate.query("ROLLBACK").catch(() => {});
            gate.release();
            for (const session of sessions)
              await pool.query('UPDATE auth_session SET "expiresAt"=$2 WHERE id=$1', [
                session.id,
                session.expiresAt,
              ]);
          }
          // Release this member's one active listing before the separate revocation fixture.
          await directory.archive(owner.headers, business.id, { expectedVersion: 1 });
        },
      );
      await t.test(
        "media and directory reject a session that expires while its unchanged row is locked",
        async () => {
          const business = await directory.create(
            owner.headers,
            { title: "Session-lock expiry fixture", categoryId: category.id },
            randomUUID(),
          );
          const signed = await auth.api.getSession({
            headers: owner.headers,
            query: { disableCookieCache: true, disableRefresh: true },
          });
          const originalExpiry = signed.session.expiresAt;
          // Freeze only the approved account projection. Real signed-session preflight still
          // runs without refresh writes, so session maintenance cannot mask this row-lock race.
          const approved = await accounts.read(owner.headers);
          const snapshotAccounts = { ...accounts, read: async () => approved };
          const guardedDirectory = createDirectoryService({
            accounts: snapshotAccounts,
            auth,
            pool,
          });
          const guardedMedia = createBusinessMediaService({
            accounts: snapshotAccounts,
            auth,
            pool,
          });
          for (const run of [
            () =>
              guardedDirectory.update(owner.headers, business.id, {
                title: "Must never replace the fixture title",
                expectedVersion: 1,
              }),
            () =>
              guardedMedia.save(
                owner.headers,
                business.id,
                "logo",
                0,
                { expectedVersion: 1, bytes: image },
                randomUUID(),
              ),
          ]) {
            const before = await counts(),
              gate = await pool.connect();
            try {
              const expiry = (
                await pool.query(
                  `UPDATE auth_session SET "expiresAt"=clock_timestamp()+interval '500 milliseconds' WHERE id=$1 RETURNING "expiresAt"`,
                  [signed.session.id],
                )
              ).rows[0].expiresAt;
              await gate.query("BEGIN");
              await gate.query("SELECT id FROM auth_session WHERE id=$1 FOR UPDATE", [
                signed.session.id,
              ]);
              const pending = run().then(
                (value) => ({ status: "fulfilled", value }),
                (reason) => ({ status: "rejected", reason }),
              );
              await waitForTwoLockWaiters(pool, applicationName, 1);
              const waiting = (
                await pool.query(
                  "SELECT xact_start FROM pg_stat_activity WHERE datname=current_database() AND application_name=$1 AND wait_event_type='Lock'",
                  [applicationName],
                )
              ).rows;
              assert.equal(waiting.length, 1);
              assert.ok(new Date(expiry) > new Date(waiting[0].xact_start));
              // No row is changed while blocked: only wall-clock expiry can invalidate it.
              await pool.query(
                "SELECT pg_sleep(greatest(0,extract(epoch from ($1::timestamptz-clock_timestamp())))+0.03)",
                [expiry],
              );
              await gate.query("COMMIT");
              const result = await pending;
              assert.equal(result.status, "rejected");
              assert.equal(result.reason.status, 401);
              assert.equal(result.reason.code, "AUTHENTICATION_REQUIRED");
              assert.deepEqual(await counts(), before);
            } finally {
              await gate.query("ROLLBACK").catch(() => {});
              gate.release();
              await pool.query('UPDATE auth_session SET "expiresAt"=$2 WHERE id=$1', [
                signed.session.id,
                originalExpiry,
              ]);
            }
          }
          assert.equal((await directory.readOwn(owner.headers, business.id)).version, 1);
          assert.equal((await media.readOwn(owner.headers, business.id)).logo, null);
        },
      );
      await t.test(
        "revoked sessions cannot write through either media or the older directory mutation after waiting on authority",
        async () => {
          const business = await directory.create(
            other.headers,
            { title: "Revocation-only fixture", categoryId: category.id },
            randomUUID(),
          );
          const before = await counts(),
            gate = await pool.connect();
          let outcomes;
          try {
            await gate.query("BEGIN");
            await gate.query("SELECT id FROM auth_user WHERE id=$1 FOR UPDATE", [other.user.id]);
            const running = Promise.allSettled([
              directory.update(other.headers, business.id, {
                title: "Must not be written",
                expectedVersion: 1,
              }),
              media.save(
                other.headers,
                business.id,
                "logo",
                0,
                { expectedVersion: 1, bytes: image },
                randomUUID(),
              ),
            ]);
            await waitForTwoLockWaiters(pool, applicationName);
            await gate.query('DELETE FROM auth_session WHERE "userId"=$1', [other.user.id]);
            await gate.query("COMMIT");
            outcomes = await running;
          } finally {
            await gate.query("ROLLBACK").catch(() => {});
            gate.release();
          }
          assert.equal(
            outcomes.filter(
              (row) =>
                row.status === "rejected" &&
                row.reason.status === 401 &&
                row.reason.code === "AUTHENTICATION_REQUIRED",
            ).length,
            2,
          );
          assert.equal((await directory.readOwn(owner.headers, business.id)).version, 1);
          assert.equal((await media.readOwn(owner.headers, business.id)).logo, null);
          assert.deepEqual(await counts(), before);
        },
      );
      await t.test(
        "archived businesses are immutable and hidden; recovering preserves private normalized images",
        async () => {
          const arranged = (await media.readOwn(owner.headers, memberBusiness.id)).gallery.map(
            (row) => row.slot,
          );
          assert.notDeepEqual(arranged, [1, 2, 3, 4, 5, 6, 7, 8]);
          memberBusiness = await directory.archive(owner.headers, memberBusiness.id, {
            expectedVersion: memberBusiness.version,
          });
          assert.equal((await media.readOwn(owner.headers, memberBusiness.id)).status, "archived");
          await deny(
            () =>
              media.save(
                owner.headers,
                memberBusiness.id,
                "logo",
                0,
                { expectedVersion: memberBusiness.version, bytes: image },
                randomUUID(),
              ),
            409,
            "BUSINESS_ARCHIVED",
          );
          await deny(
            () =>
              media.remove(
                owner.headers,
                memberBusiness.id,
                "cover",
                0,
                { expectedVersion: memberBusiness.version },
                randomUUID(),
              ),
            409,
            "BUSINESS_ARCHIVED",
          );
          await deny(
            () =>
              media.reorder(owner.headers, memberBusiness.id, {
                expectedVersion: memberBusiness.version,
                order: [1, 2, 3, 4, 5, 6, 7, 8],
              }),
            409,
            "BUSINESS_ARCHIVED",
          );
          await deny(() => media.readPublic(memberBusiness.id), 404);
          memberBusiness = await directory.recover(owner.headers, memberBusiness.id, {
            expectedVersion: memberBusiness.version,
          });
          assert.equal(memberBusiness.status, "draft");
          assert.deepEqual(
            (await media.readOwn(owner.headers, memberBusiness.id)).gallery.map((row) => row.slot),
            arranged,
          );
        },
      );
      await t.test(
        "database slot, version and append-only history constraints reject bypass attempts",
        async () => {
          const current = await directory.readOwn(owner.headers, ownerBusiness.id);
          await assert.rejects(
            pool.query(
              "INSERT INTO directory_business_image(business_id,kind,slot,bytes,mime,width,height,version) VALUES($1,'gallery',9,$2,'image/webp',80,120,$3)",
              [current.id, image, current.version],
            ),
            { code: "23514" },
          );
          await assert.rejects(
            pool.query(
              "UPDATE directory_business_image SET version=version+1 WHERE business_id=$1 AND kind='cover'",
              [current.id],
            ),
            { code: "23514" },
          );
          await assert.rejects(
            pool.query(
              "UPDATE directory_business_media_command SET result_business_version=result_business_version+1",
            ),
            { code: "23514" },
          );
          await assert.rejects(pool.query("DELETE FROM directory_business_media_event"), {
            code: "23514",
          });
        },
      );
      await t.test(
        "actual HTTP upload, anonymous versioned pixels and archive revocation share the real PostgreSQL service",
        async () => {
          const { createBusinessMediaHttpHandler } = await import(
            "../../src/server/business-media-http.ts"
          );
          const http = createBusinessMediaHttpHandler({ service: media, baseURL });
          let business = await directory.create(
            owner.headers,
            { title: "HTTP media fixture", categoryId: category.id, ...mapPoint },
            randomUUID(),
          );
          business = await directory.publish(owner.headers, business.id, {
            expectedVersion: business.version,
          });
          const headers = new Headers(owner.headers);
          headers.set("content-type", "image/png");
          headers.set("if-match", `"${business.version}"`);
          headers.set("idempotency-key", randomUUID());
          const uploaded = await http(
            new Request(`${baseURL}/api/business-media/mine/${business.id}/logo/0`, {
              method: "PUT",
              headers,
              body: image,
            }),
          );
          assert.equal(uploaded.status, 200);
          const response = await uploaded.json();
          assert.equal(response.receipt.businessVersion, business.version + 1);
          const manifest = await http(
            new Request(`${baseURL}/api/business-media/public/${business.id}`),
          );
          assert.equal(manifest.status, 200);
          const dto = await manifest.json();
          assert.equal(Object.hasOwn(dto.manifest, "businessVersion"), false);
          assert.equal(dto.manifest.logo.version, response.receipt.mediaVersion);
          const url = `${baseURL}/api/business-media/public/${business.id}/logo/0?v=${response.receipt.mediaVersion}`;
          const visible = await http(new Request(url));
          assert.equal(visible.status, 200);
          assert.equal(visible.headers.get("cache-control"), "private, max-age=2592000, immutable");
          assert.equal(visible.headers.get("x-content-type-options"), "nosniff");
          assert.equal(
            (await sharp(Buffer.from(await visible.arrayBuffer())).metadata()).width,
            512,
          );
          await directory.archive(owner.headers, business.id, {
            expectedVersion: response.receipt.businessVersion,
          });
          const revoked = await http(new Request(url));
          assert.equal(revoked.status, 404);
          assert.equal(revoked.headers.get("cache-control"), "no-store");
        },
      );

      assert.equal(outboundAttempts, 0);
      assert.deepEqual(await outsideTables(administration, schema), outside);
    } finally {
      globalThis.fetch = originalFetch;
      try {
        if (pool) await pool.end();
        if (created) {
          assert.equal(
            (
              await administration.query(
                "SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname = $1",
                [schema],
              )
            ).rows[0]?.owner,
            "ahibizz_ci",
          );
          await administration.query(`DROP SCHEMA "${schema}" CASCADE`);
          assert.equal(
            (
              await administration.query(
                "SELECT count(*)::integer AS n FROM pg_namespace WHERE nspname = $1",
                [schema],
              )
            ).rows[0].n,
            0,
          );
        }
      } finally {
        await administration.end();
      }
    }
  });
}
