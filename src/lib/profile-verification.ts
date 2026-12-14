import { verificationTicket } from "./help-center";

/** Where the member asks for the mark: a short flow of its own, ending in one request. */
export const verificationPath = "/nalog/verifikacija";
export const verificationRequestPath = "/nalog/verifikacija/zahtjev";

/** What the administration reads when the member adds no note of her own. */
export const verificationRequestText = "Zahtjev za verifikaciju profila.";
export const verificationNoteLimit = 600;

/** The reference of a verification request among the help tickets: one per sent request. */
export function verificationReference(key: string) {
  return `${verificationTicket}--${key}`;
}

/**
 * Where a member's verification stands, read from what the app already keeps: the mark itself,
 * her newest request to the administration and the administration's newest decision. The check
 * is done by hand; a request only asks for it.
 */
export type VerificationState =
  | { kind: "verified"; since: string | null }
  | { kind: "waiting"; sentAt: string }
  | { kind: "withdrawn"; at: string; reason: string }
  | { kind: "closed"; sentAt: string; closedAt: string }
  | { kind: "none" };

export function verificationState(input: {
  verified: boolean;
  request: { sentAt: string; closedAt: string | null } | null;
  decision: { verified: boolean; at: string; reason: string } | null;
}): VerificationState {
  const { verified, request, decision } = input;
  if (verified) return { kind: "verified", since: decision?.verified ? decision.at : null };
  if (request && !request.closedAt) return { kind: "waiting", sentAt: request.sentAt };
  // The mark was taken away after the newest request, or without one: that is what stands now.
  if (
    decision &&
    !decision.verified &&
    (!request || Date.parse(decision.at) >= Date.parse(request.sentAt))
  )
    return { kind: "withdrawn", at: decision.at, reason: decision.reason };
  if (request?.closedAt)
    return { kind: "closed", sentAt: request.sentAt, closedAt: request.closedAt };
  return { kind: "none" };
}

/** A new request may be sent unless the mark is there or a request is still waiting. */
export function mayRequestVerification(state: VerificationState) {
  return state.kind !== "verified" && state.kind !== "waiting";
}

export type VerificationStep = "done" | "now" | "todo";

/** The three steps on the screen: the request, the check by hand, the mark. */
export function verificationSteps(
  state: VerificationState,
): [VerificationStep, VerificationStep, VerificationStep] {
  if (state.kind === "verified") return ["done", "done", "done"];
  if (state.kind === "waiting") return ["done", "now", "todo"];
  return ["now", "todo", "todo"];
}
