import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

// Migration 0076 on the directory suite's isolated schema, run again once fixtures exist, as on
// the live database where the owner made Servisi and its subcategories in the app: moved rows
// keep their ids and slugs, businesses (a removed one too) and a change waiting for review
// follow, approving that change still works, and a paid category promotion stops the move.
const migration = readFileSync(
  new URL("../../db/migrations/0076_category_taxonomy.sql", import.meta.url),
  "utf8",
);

export async function testCategoryMove(t, { pool, directory, owner, member }) {
  const runMigration = async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(migration);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };
  const category = async (slug) =>
    (
      await pool.query(
        `SELECT id,name,slug,parent_id AS "parentId",vehicle_rental AS "vehicleRental"
           FROM directory_category WHERE slug=$1`,
        [slug],
      )
    ).rows[0];
  const business = async (id) =>
    (
      await pool.query(
        `SELECT category_id AS "categoryId",subcategory_id AS "subcategoryId",version,status,
                deleted_at IS NOT NULL AS removed,editorial_revision AS revision
           FROM directory_business WHERE id=$1`,
        [id],
      )
    ).rows[0];
  async function listing(title, categoryId, subcategoryId, extra = {}) {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO directory_business (id,owner_user_id,title,category_id,subcategory_id,status,
                                       package_access,published_at,city,country_code,latitude,
                                       longitude,editorial_revision)
       VALUES($1,$2,$3,$4,$5,'published','first_year',now(),'Zenica','BA',44.2,17.9,$6)`,
      [id, member.user.id, title, categoryId, subcategoryId, extra.revision ?? null],
    );
    return id;
  }

  await t.test(
    "0076 moves the owner's subcategories with their ids and slugs, and businesses follow",
    async () => {
      // The owner-made rows as the live database holds them (the women-only case may have made
      // Servisi already). IT is found by its name under Servisi although its slug differs.
      const services =
        (await category("servisi"))?.id ??
        (
          await pool.query(
            "INSERT INTO directory_category(id,name,slug) VALUES($1,'Servisi','servisi') RETURNING id",
            [randomUUID()],
          )
        ).rows[0].id;
      const electrician = randomUUID();
      const it = randomUUID();
      const plumber = randomUUID();
      await pool.query(
        `INSERT INTO directory_category(id,name,slug,parent_id) VALUES
           ($1,'Autoelektričar','servisi-autoelektricar',$4),
           ($2,'IT i digitalne usluge','servisi-it-qa',$4),
           ($3,'Vodoinstalater','servisi-vodoinstalater',$4)`,
        [electrician, it, plumber, services],
      );
      const auto = await category("auto-moto-servisi");
      const itMain = await category("it-i-marketing");
      assert.ok(auto && itMain);

      const reviewed = await listing("Premještanje QA pregled", services, electrician, {
        revision: JSON.stringify({
          fields: {
            title: "Premještanje QA odobreno",
            categoryId: services,
            subcategoryId: electrician,
          },
        }),
      });
      // Changes that set only the subcategory, to one that stays under Servisi or to none.
      const toPlumber = await listing(
        "Premještanje QA druga podkategorija",
        services,
        electrician,
        {
          revision: JSON.stringify({ fields: { subcategoryId: plumber } }),
        },
      );
      const toNone = await listing("Premještanje QA bez podkategorije", services, electrician, {
        revision: JSON.stringify({ fields: { subcategoryId: null } }),
      });
      const removed = await listing("Premještanje QA uklonjena", services, it);
      await pool.query(
        "UPDATE directory_business SET status='archived',archived_at=now(),deleted_at=now(),deleted_by=$2 WHERE id=$1",
        [removed, owner.user.id],
      );
      const stays = await listing("Premještanje QA ostaje", services, plumber);
      const before = await business(reviewed);

      await runMigration();

      const moved = await category("servisi-autoelektricar");
      assert.deepEqual(moved, {
        id: electrician,
        name: "Autoelektričar",
        slug: "servisi-autoelektricar",
        parentId: auto.id,
        vehicleRental: false,
      });
      assert.deepEqual(await category("servisi-it-qa"), {
        id: it,
        name: "IT i digitalne usluge",
        slug: "servisi-it-qa",
        parentId: itMain.id,
        vehicleRental: false,
      });
      assert.equal((await category("servisi-vodoinstalater")).parentId, services);
      // New subcategories appear under the owner-made main category once it exists.
      assert.equal((await category("servisi-elektricar"))?.parentId, services);

      const after = await business(reviewed);
      assert.equal(after.categoryId, auto.id);
      assert.equal(after.subcategoryId, electrician);
      assert.equal(after.version, before.version, "the owner changed nothing");
      assert.equal(after.revision.fields.categoryId, auto.id);
      assert.equal(after.revision.fields.subcategoryId, electrician);
      const gone = await business(removed);
      assert.equal(gone.removed, true);
      assert.equal(gone.categoryId, itMain.id);
      assert.equal((await business(stays)).categoryId, services);

      // The removal guard is on again and the category pair is checked again.
      assert.equal(
        (
          await pool.query(
            "SELECT tgenabled FROM pg_trigger WHERE tgname='protect_removed_directory_business'",
          )
        ).rows[0].tgenabled,
        "O",
      );
      await assert.rejects(
        pool.query("UPDATE directory_business SET title='Vraćena' WHERE id=$1", [removed]),
        (error) => /removed_directory_business/.test(error.message),
      );
      await assert.rejects(
        pool.query("UPDATE directory_business SET category_id=$2 WHERE id=$1", [stays, auto.id]),
        (error) => error.code === "23503",
      );

      // Running it again changes nothing.
      await runMigration();
      assert.deepEqual(await category("servisi-autoelektricar"), moved);
      assert.deepEqual(await business(reviewed), after);

      // Approving the change waiting for review keeps the moved pair.
      const approved = await directory.moderate(owner.headers, reviewed, {
        status: "approve-changes",
        expectedVersion: after.version,
      });
      assert.equal(approved.title, "Premještanje QA odobreno");
      assert.equal(approved.categoryId, auto.id);
      assert.equal(approved.subcategoryId, electrician);

      // A change to another subcategory, or to none, keeps Servisi and can still be approved.
      for (const [id, subcategoryId] of [
        [toPlumber, plumber],
        [toNone, null],
      ]) {
        const pending = await business(id);
        assert.equal(pending.categoryId, auto.id);
        assert.equal(pending.revision.fields.categoryId, services);
        const result = await directory.moderate(owner.headers, id, {
          status: "approve-changes",
          expectedVersion: pending.version,
        });
        assert.equal(result.categoryId, services);
        assert.equal(result.subcategoryId, subcategoryId);
      }
    },
  );

  await t.test("a pending or active category promotion stops the move", async () => {
    const services = (await category("servisi")).id;
    const transport = randomUUID();
    await pool.query(
      `INSERT INTO directory_category(id,name,slug,parent_id)
       VALUES($1,'Transport i selidbe','servisi-transport-i-selidbe',$2)`,
      [transport, services],
    );
    const promoted = await listing("Premještanje QA promocija", services, transport);
    const scope = (
      await pool.query(
        `INSERT INTO promotion_scope(kind,scope_key) VALUES('category',$1)
         ON CONFLICT (kind,scope_key) DO UPDATE SET scope_key=EXCLUDED.scope_key RETURNING id`,
        [services],
      )
    ).rows[0].id;
    const order = randomUUID();
    await pool.query(
      `INSERT INTO promotion_order(id,business_id,owner_id,kind,scope_id,scope_key,duration_days,
                                   starts_at,ends_at,amount_bam_minor,amount_eur_minor,
                                   payment_reference,status,bank_details)
       VALUES($1,$2,$3,'category',$4,$5,7,now(),now()+interval '7 days',1000,511,$6,'pending','{}')`,
      [order, promoted, member.user.id, scope, services, `AHI-${randomBytes(16).toString("hex")}`],
    );
    await assert.rejects(runMigration(), /category_move_has_active_promotion/);
    // Nothing moved and the order is untouched.
    assert.equal((await category("servisi-transport-i-selidbe")).parentId, services);
    assert.equal((await business(promoted)).categoryId, services);
    assert.equal(
      (await pool.query("SELECT status FROM promotion_order WHERE id=$1", [order])).rows[0].status,
      "pending",
    );
    // Once the administration settled it, the move goes through.
    await pool.query("UPDATE promotion_order SET status='cancelled' WHERE id=$1", [order]);
    await runMigration();
    const logistics = await category("transport-i-logistika");
    assert.equal((await category("servisi-transport-i-selidbe")).parentId, logistics.id);
    assert.equal((await business(promoted)).categoryId, logistics.id);
  });
}
