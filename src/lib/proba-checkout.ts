import { membershipPath } from "./packages";

/**
 * The trial app's stand-in for Dodo's checkout page (docs/handover/PROBA.md, part 7): where its
 * page lives and how one of its sessions is named. Shared by the server, which hands the address
 * out as the "checkout URL", and the payment screens, which draw the trial panel for it instead
 * of loading Dodo's frame. Nothing here switches anything on: the page and its interface answer
 * 404 unless the server is the trial app and has no Dodo settings of its own.
 */
export const probaCheckoutBase = `${membershipPath}/proba`;

const sessionPattern = /^cks_proba_[a-f0-9]{24}$/;

/** Whether a value is the id of one of the simulator's checkout sessions. */
export function isProbaCheckoutId(value: unknown): value is string {
  return typeof value === "string" && sessionPattern.test(value);
}

export function probaCheckoutPath(sessionId: string): string {
  return `${probaCheckoutBase}/${sessionId}`;
}

/**
 * The session a checkout address names, when it is the simulator's page on this very site and
 * nothing more (no credentials, query or fragment); null for every other address, Dodo's own
 * included.
 */
export function probaCheckoutSession(checkoutUrl: string, origin: string): string | null {
  let url: URL;
  try {
    url = new URL(checkoutUrl);
  } catch {
    return null;
  }
  if (url.origin !== origin || url.username || url.password || url.search || url.hash) return null;
  const id = url.pathname.startsWith(`${probaCheckoutBase}/`)
    ? url.pathname.slice(probaCheckoutBase.length + 1)
    : "";
  return isProbaCheckoutId(id) ? id : null;
}

/** What the simulator's checkout shows and where its three actions lead. */
export type ProbaCheckoutView = {
  sessionId: string;
  /** A membership (a subscription) or a pack of Ahi credits (a one-time payment). */
  item: { kind: "membership"; package: string } | { kind: "credits"; credits: number };
  /** The catalogue price in convertible marks and what the live app would charge, in euro cents. */
  kmPrice: number;
  eurCents: number;
  /** What would be taken today: 0 for Basic bought with free days left. */
  todayEurCents: number;
  /** `open` until one of the two outcomes is chosen; a session is settled once. */
  status: "open" | "paid" | "declined";
  /** Where Dodo would send the person after the payment: the app's own return page. */
  returnPath: string;
  /** Where "Odustani" leads, and where a declined payment is tried again. */
  backPath: string;
  retryPath: string;
};

export function readProbaCheckoutView(value: unknown): ProbaCheckoutView | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const view = value as Record<string, unknown>;
  const item = view.item as Record<string, unknown> | null | undefined;
  const path = (entry: unknown) => typeof entry === "string" && /^\/(?!\/)/.test(entry);
  const whole = (entry: unknown) => typeof entry === "number" && Number.isSafeInteger(entry);
  if (
    !isProbaCheckoutId(view.sessionId) ||
    !item ||
    typeof item !== "object" ||
    !(
      (item.kind === "membership" && typeof item.package === "string") ||
      (item.kind === "credits" && whole(item.credits))
    ) ||
    typeof view.kmPrice !== "number" ||
    !whole(view.eurCents) ||
    !whole(view.todayEurCents) ||
    !["open", "paid", "declined"].includes(view.status as string) ||
    !path(view.returnPath) ||
    !path(view.backPath) ||
    !path(view.retryPath)
  )
    return null;
  return value as ProbaCheckoutView;
}
