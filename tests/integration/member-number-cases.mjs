import assert from "node:assert/strict";

/**
 * Migration 0073 (membership cards, 2026-12-01) on the directory suite's isolated schema: every
 * account has a unique member number that never changes, a new account gets the next one, and
 * the member's own card reads the package by the rule of "Moj profil". Made-up accounts only.
 */
export async function testMemberNumbers(t, { pool, owner, member }) {
  const { readOwnMemberCard } = await import("../../src/server/member-card.ts");
  const { formatMemberNumber } = await import("../../src/lib/member-card.ts");

  await t.test("every account holds one unique member number in joining order", async () => {
    const rows = (
      await pool.query('SELECT id, member_number FROM auth_user ORDER BY "createdAt", id')
    ).rows;
    assert.ok(rows.length >= 2);
    const numbers = rows.map((row) => row.member_number);
    assert.ok(numbers.every((n) => Number.isInteger(n) && n > 0));
    assert.equal(new Set(numbers).size, numbers.length);
    assert.deepEqual(
      [...numbers].sort((a, b) => a - b),
      numbers,
    );
  });

  await t.test("a member number cannot be changed or reused", async () => {
    const [{ member_number: before }] = (
      await pool.query("SELECT member_number FROM auth_user WHERE id=$1", [member.user.id])
    ).rows;
    await assert.rejects(
      pool.query("UPDATE auth_user SET member_number=member_number+100000 WHERE id=$1", [
        member.user.id,
      ]),
      /member_number_fixed/,
    );
    const [{ member_number: owners }] = (
      await pool.query("SELECT member_number FROM auth_user WHERE id=$1", [owner.user.id])
    ).rows;
    await assert.rejects(
      pool.query(
        `INSERT INTO auth_user(id,name,email,"emailVerified","createdAt","updatedAt",member_number)
         VALUES('member-number-copy','Kopija Primjer','kopija@directory-fixture.invalid',false,now(),now(),$1)`,
        [owners],
      ),
      (error) => error.constraint === "auth_user_member_number_unique",
    );
    // Updating anything else leaves the number as it was.
    await pool.query("UPDATE auth_user SET name=name WHERE id=$1", [member.user.id]);
    const [{ member_number: after }] = (
      await pool.query("SELECT member_number FROM auth_user WHERE id=$1", [member.user.id])
    ).rows;
    assert.equal(after, before);
  });

  await t.test("the member's own card shows the number, the package and the year", async () => {
    const card = await readOwnMemberCard(pool, member.user.id);
    assert.ok(card);
    assert.equal(card.accountId, member.user.id);
    assert.match(formatMemberNumber(card.memberNumber), /^AB-\d{6,}$/);
    const held = (
      await pool.query("SELECT package FROM account_package WHERE user_id=$1", [member.user.id])
    ).rows[0]?.package;
    assert.equal(card.tier, held ?? "basic");
    assert.ok(card.sinceYear >= 2026);
    assert.equal(typeof card.profilePublic, "boolean");
    assert.equal(await readOwnMemberCard(pool, "no-such-account"), null);
  });
}
