import { msg } from "./i18n/translate";

export type OwnerDecision = "approve" | "decline" | "cancel";

/** What the owner reads after answering a rental or stay from the agenda. */
export function ownerDecisionNotice(kind: "rental" | "stay", action: OwnerDecision) {
  if (action === "decline") return msg("Zahtjev je odbijen.");
  if (kind === "rental")
    return action === "approve" ? msg("Najam je potvrđen.") : msg("Najam je otkazan.");
  return action === "approve" ? msg("Boravak je potvrđen.") : msg("Boravak je otkazan.");
}

/** Said when the owner opens the agenda from a mail link and nothing waits or is agreed. */
export function ownerAgendaEmpty(kind: "rental" | "stay") {
  return kind === "rental"
    ? msg("Nema zahtjeva ni potvrđenih najmova.")
    : msg("Nema zahtjeva ni potvrđenih boravaka.");
}
