/**
 * An administrator sets an account's package (src/server/account-package.ts); the isolated
 * fixtures write the same two rows directly so a case can move one owner between packages.
 */
export async function holdPackage(pool, account, pkg, actor) {
  const held = await pool.query("SELECT package,version FROM account_package WHERE user_id=$1", [
    account.user.id,
  ]);
  const previous = held.rows[0]?.package ?? "basic";
  if (previous === pkg) return;
  const version = (held.rows[0]?.version ?? 0) + 1;
  await pool.query(
    `INSERT INTO account_package(user_id,package,version) VALUES($1,$2,$3)
     ON CONFLICT(user_id) DO UPDATE SET package=EXCLUDED.package,version=EXCLUDED.version,updated_at=now()`,
    [account.user.id, pkg, version],
  );
  await pool.query(
    `INSERT INTO account_package_decision(user_id,result_version,previous_package,package,actor_user_id,reason)
     VALUES($1,$2,$3,$4,$5,'Fixture: unit limits by package')`,
    [account.user.id, version, previous, pkg, actor.user.id],
  );
}
