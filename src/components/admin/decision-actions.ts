"use client";

import {
  adminBusinessPath,
  adminSectionPath,
  investorApplicationsPath,
} from "../../lib/admin-navigation";
import type { DecisionKind, DecisionRow } from "../../lib/admin-overview";
import { msg, type Translate } from "../../lib/i18n/translate";
import { AdminRequestError, adminActorRequest, responseData } from "./responses";

export const kindLabels: Record<DecisionKind, string> = {
  nalog: msg("Nalog"),
  djelatnost: msg("Djelatnost"),
  reel: msg("Reel"),
  prijava: msg("Prijava"),
  investitor: msg("Investitor"),
};

/**
 * Only accounts and Reels are decided right on the board, through the same endpoints their own
 * screens use. A business, a report and an investor's application keep their full screens: the
 * board opens them, so no decision logic is written twice.
 */
export function decidesHere(row: DecisionRow): boolean {
  return row.column === "novo" && !row.readOnly && (row.kind === "nalog" || row.kind === "reel");
}

/**
 * A new account that has not confirmed its address: it is already approved, so the one thing
 * to do is send a new link. Accounts still pending with no confirmation wait in "dopuna".
 */
export function needsConfirmationLink(row: DecisionRow): boolean {
  return row.kind === "nalog" && row.column === "novo" && row.readOnly;
}

/** Sends the person a new link to confirm her address, as "Članovi" does. */
export async function sendConfirmationLink(accountId: string, row: DecisionRow): Promise<void> {
  const request = adminActorRequest(accountId);
  const body = await responseData(
    await request(`/api/admin/accounts/${encodeURIComponent(row.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ send: "verification" }),
    }),
  );
  if (body.sent !== "verification") throw new AdminRequestError(502);
}

export function decisionHref(row: DecisionRow): string | null {
  if (row.kind === "nalog") return adminSectionPath("accounts");
  if (row.kind === "djelatnost") return row.businessId ? adminBusinessPath(row.businessId) : null;
  if (row.kind === "reel") return "/administracija/reels";
  if (row.kind === "investitor") return `${investorApplicationsPath}/${encodeURIComponent(row.id)}`;
  return "/administracija/zahtjevi";
}

/** A report's card is named by its subject, a text of the interface; the rest by a name. */
export const decisionTitle = (row: DecisionRow, t: Translate) =>
  row.kind === "prijava" ? t(row.title) : row.title;

export const returnLabels: Partial<Record<DecisionKind, string>> = {
  nalog: msg("Odbij"),
  reel: msg("Vrati"),
};

/** Approve or send back one account or Reel; a Reel goes back only with a reason. */
export async function decide(
  accountId: string,
  row: DecisionRow,
  action: "approve" | "return",
  reason = "",
): Promise<void> {
  const request = adminActorRequest(accountId);
  if (row.kind === "nalog") {
    await responseData(
      await request(`/api/admin/accounts/${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approval: action === "approve" ? "approved" : "suspended",
          expected: "pending",
        }),
      }),
    );
    return;
  }
  if (row.kind === "reel") {
    const text = reason.trim();
    if (action === "return" && (text.length < 1 || text.length > 600))
      throw new AdminRequestError(400, "REASON_REQUIRED");
    const response = await request(`/api/reels/moderation/${encodeURIComponent(row.id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action === "approve" ? { action } : { action: "reject", reason: text }),
    });
    if (!response.ok) await responseData(response);
    return;
  }
  throw new AdminRequestError(400, "NOT_DECIDED_HERE");
}
