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
  /** The founder's personal account: the account menu shows the way into the administration. */
  founder: boolean;
  /** The address of the person's own picture, for the phone dock. */
  photo: string | null;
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
    // An answer without a mark (an older one) reads as none, never as a broken menu.
    inspector: account.inspector === true && !account.administration,
    founder: account.founder === true && !account.administration,
    photo: typeof account.photo === "string" ? account.photo : null,
  };
}

/**
 * What the phone dock shows of the account the header last read: it stands apart from the header
 * and reads no account of its own. Presentation only.
 */
export type DockAccount = Pick<HeaderMenuAccount, "administration" | "photo">;
export const noDockAccount: DockAccount = { administration: false, photo: null };
let dockAccount = noDockAccount;
const dockListeners = new Set<() => void>();
export function shareDockAccount(next: Partial<DockAccount>) {
  const { administration, photo } = { ...dockAccount, ...next };
  if (administration === dockAccount.administration && photo === dockAccount.photo) return;
  dockAccount = { administration, photo };
  for (const listener of dockListeners) listener();
}
export function subscribeDockAccount(listener: () => void) {
  dockListeners.add(listener);
  return () => {
    dockListeners.delete(listener);
  };
}
export const dockAccountShown = () => dockAccount;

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
