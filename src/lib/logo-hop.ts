/** The accounts that have had their welcome hop on this device. */
export const welcomeHopStorageKey = "ahibizz.welcome-hop.v1";

/** Only the most recent accounts are kept, so the list never grows without end. */
const remembered = 20;

type HopStorage = Pick<Storage, "getItem" | "setItem">;

/**
 * The full stop hops over the letters once, the first time an account arrives signed in on this
 * device (LogoAnimSkok). Returns true exactly once per account and remembers it. When storage
 * cannot be read or written it returns false: a hop that could not be remembered would come back
 * on every visit.
 */
export function claimWelcomeHop(storage: HopStorage | null | undefined, accountId: string) {
  if (!storage || !accountId) return false;
  try {
    let seen: string[] = [];
    const stored = storage.getItem(welcomeHopStorageKey);
    if (stored !== null) {
      const parsed: unknown = JSON.parse(stored);
      if (!Array.isArray(parsed)) return false;
      seen = parsed.filter((value): value is string => typeof value === "string");
    }
    if (seen.includes(accountId)) return false;
    storage.setItem(welcomeHopStorageKey, JSON.stringify([...seen, accountId].slice(-remembered)));
    return true;
  } catch {
    return false;
  }
}
