/**
 * What Dodo's checkout frame tells the page, read tolerantly. The browser library hands every
 * event on as `{ event_type, data: { message: {...}, timestamp } }` (seen against Dodo's test
 * mode, 2026-12-06); earlier shapes carried the same fields directly in `data`. Whatever is read
 * here is a hint for the interface only: the server decides what was paid.
 */
export type FrameEvent = { event_type: string; data?: Record<string, unknown> };

/** The fields of an event, wherever this version of the library put them. */
export function frameMessage(event: FrameEvent): Record<string, unknown> {
  const data = event.data ?? {};
  const message = data.message;
  return message && typeof message === "object" && !Array.isArray(message)
    ? (message as Record<string, unknown>)
    : data;
}

/**
 * What the frame says it will charge now, in minor units, or null when it does not say. For a
 * subscription with free days `finalTotal` is 0 while `total` is the later monthly amount.
 */
export function frameBreakdown(event: FrameEvent): { amount: number; currency: string } | null {
  const message = frameMessage(event);
  const amount = message.finalTotal ?? message.total;
  const currency = message.finalTotalCurrency ?? message.currency;
  return typeof amount === "number" && typeof currency === "string" ? { amount, currency } : null;
}

/** Whether the frame reports that the payment went through (never taken as the outcome). */
export function frameReportsSuccess(event: FrameEvent): boolean {
  if (event.event_type === "checkout.redirect_requested") return true;
  return event.event_type === "checkout.status" && frameMessage(event).status === "succeeded";
}
