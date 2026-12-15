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
  // The route answers a guest with no account (200), so a guest's console stays clean.
  if (account === null) return "guest";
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
 * Whether the account the header last read is the administration account, for the phone dock,
 * which stands apart from the header and reads no account of its own. Presentation only.
 */
let administrationShown = false;
const administrationListeners = new Set<() => void>();
export function shareAdministrationAccount(value: boolean) {
  if (administrationShown === value) return;
  administrationShown = value;
  for (const listener of administrationListeners) listener();
}
export function subscribeAdministrationAccount(listener: () => void) {
  administrationListeners.add(listener);
  return () => {
    administrationListeners.delete(listener);
  };
}
export const administrationAccountShown = () => administrationShown;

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
