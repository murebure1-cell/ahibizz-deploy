import type { AccountChoices } from "../lib/account-choices";
import { createAccountChoicesService } from "./account-choices";
import { getAuthDatabasePool, getAuthService } from "./auth/service";

type ReadChoices = (headers: Headers) => Promise<AccountChoices>;

function accountChoices(): ReadChoices | null {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? (headers) => createAccountChoicesService(auth, pool).read(headers) : null;
}

/**
 * Whether the signed-in visitor switched "Pogodnosti za sestre" on. It only decides which options
 * a page shows; every rule is enforced on the server whatever it says. A guest, an account without
 * a saved choice and any failure all read as off, so a page never breaks on it.
 */
export async function sisterBenefitsOn(
  headers: Headers,
  read: ReadChoices | null = accountChoices(),
): Promise<boolean> {
  if (!read || !headers.get("cookie")) return false;
  try {
    return (await read(headers)).sistersBenefits === true;
  } catch {
    return false;
  }
}
