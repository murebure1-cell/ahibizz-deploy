import { type Appearance, isAppearance } from "./appearance";
import { type NavigationRole, readEligibleNavigationRole } from "./session-navigation";

export type HeaderMenuAccount = {
  id: string;
  name: string;
  role: NavigationRole;
  appearance: Appearance;
  /** The separate "AhiBizz administracija" account: the menus show only the administration. */
  administration: boolean;
  /** The account carries the mark "Inspektor": the account menu shows "Inspekcija". */
  inspector: boolean;
};
export async function headerMenuRequest({
  signal,
}: {
  signal: AbortSignal;
}): Promise<HeaderMenuAccount | "guest" | "unknown" | "failed"> {
  const response = await fetch("/api/account/menu", {
    credentials: "same-origin",
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal,
  });
  if (response.status === 401) return "guest";
  if (!response.ok) return response.status >= 500 ? "failed" : "unknown";
  const { account } = await response.json().catch(() => ({}));
  const role = readEligibleNavigationRole(account);
  if (
    !role ||
    typeof account.name !== "string" ||
    !isAppearance(account.appearance) ||
    typeof account.administration !== "boolean" ||
    (account.administration && role !== "owner")
  )
    return "unknown";
  return {
    id: account.id,
    name: account.name,
    role,
    appearance: account.appearance,
    administration: account.administration,
    // An answer without the mark (an older one) reads as no inspector, never as a broken menu.
    inspector: account.inspector === true && !account.administration,
  };
}

/**
 * What the header last read about the account, for the phone's bar, which stands apart from the
 * header and reads no account of its own: who it is, whether it is the separate administration
 * account, and the counts the header already reads (unread conversations, businesses; null
 * while unknown). Presentation only; every page and interface checks the session itself.
 */
export type SharedHeaderAccount = {
  id: string;
  name: string;
  owner: boolean;
  administration: boolean;
  unread: number;
  businesses: number | null;
};
let sharedAccount: SharedHeaderAccount | null = null;
const accountListeners = new Set<() => void>();
export function shareHeaderAccount(value: SharedHeaderAccount | null) {
  const same =
    value === sharedAccount ||
    (value !== null &&
      sharedAccount !== null &&
      (Object.keys(value) as (keyof SharedHeaderAccount)[]).every(
        (key) => value[key] === sharedAccount?.[key],
      ));
  if (same) return;
  sharedAccount = value;
  for (const listener of accountListeners) listener();
}
export function subscribeHeaderAccount(listener: () => void) {
  accountListeners.add(listener);
  return () => {
    accountListeners.delete(listener);
  };
}
export const headerAccountShown = () => sharedAccount;

export type HeaderAccess = NavigationRole | "unknown" | "guest";
export type HeaderAccessRequest = (options: { signal: AbortSignal }) => Promise<HeaderAccess>;

export function readHeaderAccess(value: unknown): HeaderAccess {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !Object.hasOwn(value, "account")
  )
    return "unknown";
  return readEligibleNavigationRole((value as Record<string, unknown>).account) ?? "unknown";
}

export const headerAccessRequest: HeaderAccessRequest = async ({ signal }) => {
  const response = await fetch("/api/account", {
    method: "GET",
    credentials: "same-origin",
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal,
  });
  if (response.status === 401) return "guest";
  if (!response.ok) return "unknown";
  return readHeaderAccess(await response.json().catch(() => null));
};
