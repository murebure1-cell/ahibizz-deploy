import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import nodemailer from "nodemailer";
import type { CalendarKind } from "../../lib/business-today";
import type { OpeningVariant } from "../../lib/opening-mail";
import type { PackageId } from "../../lib/packages";
import { supportEmail } from "../../lib/support-requests";
import { type BillingEmail, billingEmailKinds, billingMailContent } from "../mail/billing";
import { type BookingMailDetail, type BookingMailEvent, bookingMailContent } from "../mail/booking";
import { emailLogoCid, renderAhiEmail } from "../mail/layout";
import { moderationMailContent } from "../mail/moderation";
import { type NoticeEmail, noticeEmailKinds, noticeMailContent } from "../mail/notice";
import { approvalReviewContent, openingContent } from "../mail/opening";
import {
  type PreregistrationMailBusiness,
  preregistrationMailContent,
} from "../mail/preregistration";
import { type SponsoredEmail, sponsoredEmailKinds, sponsoredMailContent } from "../mail/sponsored";
import { failed, recordFault, worked } from "../system-log";
import type { SmtpConfiguration } from "./config";

export type AuthEmail = Readonly<{
  kind: "verification" | "password-reset";
  to: string;
  url: string;
}>;
export type AuthEmailSender = (message: AuthEmail) => Promise<void>;
export type ApprovalEmail = Readonly<{
  kind: "account-approved";
  to: string;
  url: string;
  decisionId: string;
}>;
export type ApprovalEmailSender = (message: ApprovalEmail) => Promise<void>;
/**
 * The one message to a person whose pre-registration the administration brought in. It carries
 * no link into the app, which is closed: `url` is the site's own address, for the footer.
 */
export type PreregistrationEmail = Readonly<{
  kind: "preregistration";
  to: string;
  url: string;
  /** The businesses added for the person, each with what it still lacks. */
  businesses: readonly PreregistrationMailBusiness[];
  accountPackage?: PackageId;
  /** The identity of this message, the same on every attempt to send it. */
  noticeId: string;
}>;
export type PreregistrationEmailSender = (message: PreregistrationEmail) => Promise<void>;
/**
 * "AhiBizz je otvoren", sent by the administration's own action once the app is open
 * (src/server/opening-mail/service.ts). `url` is the button's target: the recovery link, the
 * confirmation link or the sign-in page, by `variant`.
 */
export type OpeningEmail = Readonly<{
  kind: "opening";
  to: string;
  variant: OpeningVariant;
  url: string;
  /** The names of the businesses the import prepared for the person; none for "confirm". */
  businesses: readonly string[];
  /** The account still waits for the administration's approval. */
  pending: boolean;
  /** Setting the password also confirms the address: an account the import made. */
  confirmsAddress: boolean;
  /** The identity of this message, the same on every attempt to send it. */
  mailId: string;
}>;
export type OpeningEmailSender = (message: OpeningEmail) => Promise<void>;
/**
 * To an administration account: accounts that confirmed their address and wait for approval,
 * by name only (src/server/auth/approval-review.ts).
 */
export type ApprovalReviewEmail = Readonly<{
  kind: "approval-review";
  to: string;
  /** The administration's list of accounts waiting for approval. */
  url: string;
  /** The accounts named for the first time in this message. */
  names: readonly string[];
  /** How many accounts wait for approval in all. */
  total: number;
  mailId: string;
}>;
export type ApprovalReviewEmailSender = (message: ApprovalReviewEmail) => Promise<void>;
/**
 * A committed change to a service appointment, a vehicle rental or a stay, to the other party
 * (src/server/booking-mail.ts). `url` is the owner's calendar or the customer's "Moji termini".
 */
export type BookingEmail = Readonly<{
  kind: "booking";
  to: string;
  url: string;
  category: CalendarKind;
  event: BookingMailEvent;
  details: readonly BookingMailDetail[];
  /** The account_activity row the change made: the same on every attempt to send it. */
  mailId: string;
}>;
export type BookingEmailSender = (message: BookingEmail) => Promise<void>;
/**
 * Warnings, suspensions and inspection tasks (migration 0071; src/server/moderation/mail.ts).
 * `mailId` is the moderation_mail row: the same on every attempt to send it. The texts are read
 * from the decision rows at send time; nothing here names who reported a business.
 */
export type WarningEmail = Readonly<{
  kind: "warning";
  to: string;
  /** The owner's "Moje djelatnosti". */
  url: string;
  mailId: string;
  business: string;
  sequence: number;
  rule: string;
  finding: string;
  /** The day of the unannounced visit (YYYY-MM-DD) for a warning from an inspection. */
  checkedOn: string | null;
}>;
export type BusinessSuspensionEmail = Readonly<{
  kind: "business-suspension";
  to: string;
  url: string;
  mailId: string;
  business: string;
  rule: string;
  finding: string;
}>;
export type AccountSuspensionEmail = Readonly<{
  kind: "account-suspension";
  to: string;
  /** The site's own address: the account cannot sign in, so there is no button. */
  url: string;
  mailId: string;
  reason: string;
}>;
export type InspectionTaskEmail = Readonly<{
  kind: "inspection-task";
  to: string;
  /** The task in the app, /inspekcija/{id}. */
  url: string;
  mailId: string;
  business: string;
  city: string | null;
  rule: string;
}>;
/** A guest's review waits for this link (migration 0072); the token is only in the fragment. */
export type ReviewConfirmationEmail = Readonly<{
  kind: "review-confirmation";
  to: string;
  /** /recenzija/potvrda#k={token}: the token never reaches a server log. */
  url: string;
  mailId: string;
  business: string;
}>;
export type ReviewRemovedEmail = Readonly<{
  kind: "review-removed";
  to: string;
  /** The site's own address; the message has no button. */
  url: string;
  mailId: string;
  business: string;
  reason: string;
}>;
export type ModerationEmail =
  | WarningEmail
  | BusinessSuspensionEmail
  | AccountSuspensionEmail
  | InspectionTaskEmail
  | ReviewConfirmationEmail
  | ReviewRemovedEmail;
export type ModerationEmailSender = (message: ModerationEmail) => Promise<void>;
type Outgoing =
  | AuthEmail
  | BookingEmail
  | ApprovalEmail
  | PreregistrationEmail
  | OpeningEmail
  | ApprovalReviewEmail
  | ModerationEmail
  | NoticeEmail
  | BillingEmail
  | SponsoredEmail;

export class AuthEmailDeliveryError extends Error {
  constructor() {
    super("Authentication email could not be sent.");
  }
}

const mailKinds = new Set([
  "verification",
  "password-reset",
  "account-approved",
  "preregistration",
  "opening",
  "approval-review",
  "booking",
  "warning",
  "business-suspension",
  "account-suspension",
  "inspection-task",
  "review-confirmation",
  "review-removed",
  ...noticeEmailKinds,
  ...billingEmailKinds,
  ...sponsoredEmailKinds,
]);
const smtpCodes = new Set([
  "EAUTH",
  "EENVELOPE",
  "EMESSAGE",
  "ECONNECTION",
  "ETIMEDOUT",
  "ESOCKET",
  "EDNS",
  "ETLS",
  "EREQUIRETLS",
  "EPROTOCOL",
  "ESTREAM",
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_HAS_EXPIRED",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "SELF_SIGNED_CERT_IN_CHAIN",
]);
const smtpCommands = new Set([
  "API",
  "CONN",
  "EHLO",
  "HELO",
  "STARTTLS",
  "AUTH LOGIN",
  "AUTH PLAIN",
  "AUTH CRAM-MD5",
  "AUTH XOAUTH2",
  "MAIL FROM",
  "RCPT TO",
  "DATA",
  "RSET",
]);
const failureWindows = new Map<string, { since: number; count: number }>();

function deliveryFailure(
  kind: Outgoing["kind"],
  stage: "link" | "recipient" | "smtp",
  error?: unknown,
) {
  const safeKind = mailKinds.has(kind) ? kind : "unknown";
  const smtp = (error ?? {}) as { code?: unknown; command?: unknown; responseCode?: unknown };
  // SMTP's response, message, envelope and stack may contain recipient details or secrets.
  const code = typeof smtp.code === "string" && smtpCodes.has(smtp.code) ? smtp.code : "OTHER";
  const command =
    typeof smtp.command === "string" && smtpCommands.has(smtp.command) ? smtp.command : "OTHER";
  const status =
    typeof smtp.responseCode === "number" &&
    Number.isInteger(smtp.responseCode) &&
    smtp.responseCode >= 400 &&
    smtp.responseCode <= 599
      ? smtp.responseCode
      : null;
  if (stage === "smtp") {
    const cause = ["SMTP", code, command, status ?? ""].join(" ").trim();
    // A refused recipient is that address's trouble; anything else stops everybody's mail.
    if (code === "EENVELOPE" && command === "RCPT TO") recordFault("job", "mail", cause);
    else failed("mail", cause);
  }
  const now = Date.now();
  let window = failureWindows.get(safeKind);
  if (!window || now - window.since >= 60_000) {
    window = { since: now, count: 0 };
    failureWindows.set(safeKind, window);
  }
  if (window.count < 5) {
    window.count++;
    console.error("auth_mail_delivery_failed", {
      kind: safeKind,
      stage,
      ...(stage === "smtp" ? { code, command, status } : {}),
    });
  }
  return new AuthEmailDeliveryError();
}

/**
 * better-auth reports a password link as sent even when the mail failed (it swallows the error).
 * A caller that must know, such as the administration's "Pošalji link za novu lozinku", runs the
 * request inside this store and reads `failed` afterwards.
 */
export const authMailOutcome = new AsyncLocalStorage<{ failed: boolean }>();

export function guardedAuthEmailSender(baseURL: string, deliver: AuthEmailSender): AuthEmailSender {
  const sender: AuthEmailSender = async (message) => {
    try {
      await send(message);
    } catch (error) {
      const outcome = authMailOutcome.getStore();
      if (outcome) outcome.failed = true;
      throw error;
    }
  };
  const send: AuthEmailSender = async (message) => {
    const target = URL.canParse(message.url) ? new URL(message.url) : null;
    if (
      !target ||
      target.origin !== baseURL ||
      !target.pathname.startsWith("/api/auth/") ||
      target.username ||
      target.password
    ) {
      throw deliveryFailure(message.kind, "link");
    }
    if (/[\r\n]/.test(message.to)) throw deliveryFailure(message.kind, "recipient");
    try {
      await deliver(message);
    } catch (error) {
      if (error instanceof AuthEmailDeliveryError) throw error;
      throw deliveryFailure(message.kind, "smtp", error);
    }
  };
  return sender;
}

/** The SMTP transport is not constructed until an email is actually requested. */
export function createSmtpSender(config: SmtpConfiguration) {
  let transport: ReturnType<typeof nodemailer.createTransport> | undefined;
  return async (message: Outgoing): Promise<void> => {
    const { to } = message;
    try {
      if (!transport)
        transport = nodemailer.createTransport({
          host: config.host,
          port: config.port,
          secure: config.secure,
          requireTLS: !config.secure,
          auth: { user: config.user, pass: config.password },
          tls: { rejectUnauthorized: true },
          connectionTimeout: 5000,
          greetingTimeout: 5000,
          socketTimeout: 10000,
          logger: false,
          debug: false,
        });
      const content = emailContent(message);
      await transport.sendMail({
        from: { name: "AhiBizz", address: config.from },
        replyTo: { name: "AhiBizz podrška", address: supportEmail },
        attachments: [
          {
            filename: "ahibizz.png",
            path: path.join(process.cwd(), "public", "brand", "email-wordmark.png"),
            cid: emailLogoCid,
            contentType: "image/png",
            contentDisposition: "inline",
          },
        ],
        to: { name: "", address: to },
        ...messageIdentity(message, config.from.split("@")[1] ?? ""),
        ...content,
      });
      worked("mail");
    } catch (error) {
      throw deliveryFailure(message.kind, "smtp", error);
    }
  };
}

/** The Message-ID of a message that may be sent again, so a repeat is recognisable as one. */
function messageIdentity(message: Outgoing, domain: string): { messageId?: string } {
  switch (message.kind) {
    case "account-approved":
      return { messageId: `<approval-${message.decisionId}@${domain}>` };
    case "preregistration":
      return { messageId: `<preregistration-${message.noticeId}@${domain}>` };
    case "opening":
      return { messageId: `<opening-${message.mailId}@${domain}>` };
    case "approval-review":
      return { messageId: `<approval-review-${message.mailId}@${domain}>` };
    case "booking":
      return { messageId: `<booking-${message.mailId}@${domain}>` };
    case "warning":
    case "business-suspension":
    case "account-suspension":
    case "inspection-task":
    case "review-confirmation":
    case "review-removed":
      return { messageId: `<moderation-${message.mailId}@${domain}>` };
    case "business-submitted":
    case "business-published":
    case "business-returned":
    case "business-changes-rejected":
    case "business-by-administration":
    case "verification-result":
    case "account-rejected":
    case "support-received":
    case "support-answered":
    case "profile-deleted":
    case "password-changed":
    case "new-sign-in":
    case "new-message":
    case "new-review":
    case "admin-waiting":
    case "reel-decided":
      return { messageId: `<notice-${message.mailId}@${domain}>` };
    case "membership-free-30":
    case "membership-free-7":
    case "membership-free-ended":
      return { messageId: `<billing-${message.mailId}@${domain}>` };
    case "sponsored-started":
    case "sponsored-ending":
    case "sponsored-ended":
      return { messageId: `<sponsored-${message.mailId}@${domain}>` };
    default:
      return {};
  }
}

export function emailContent(message: Outgoing) {
  switch (message.kind) {
    case "opening":
      return openingContent(message);
    case "approval-review":
      return approvalReviewContent(message);
    case "booking":
      return bookingMailContent(message);
    case "warning":
    case "business-suspension":
    case "account-suspension":
    case "inspection-task":
    case "review-confirmation":
    case "review-removed":
      return moderationMailContent(message);
    case "business-submitted":
    case "business-published":
    case "business-returned":
    case "business-changes-rejected":
    case "business-by-administration":
    case "verification-result":
    case "account-rejected":
    case "support-received":
    case "support-answered":
    case "profile-deleted":
    case "password-changed":
    case "new-sign-in":
    case "new-message":
    case "new-review":
    case "admin-waiting":
    case "reel-decided":
      return noticeMailContent(message);
    case "membership-free-30":
    case "membership-free-7":
    case "membership-free-ended":
      return billingMailContent(message);
    case "sponsored-started":
    case "sponsored-ending":
    case "sponsored-ended":
      return sponsoredMailContent(message);
    case "preregistration":
      // No button and no link into the app: it is closed, and nothing is asked of the person.
      return preregistrationMailContent(message);
    case "account-approved":
      return renderAhiEmail({
        subject: "Nalog je odobren — AhiBizz",
        title: "Nalog je odobren",
        intro: "Tvoj AhiBizz nalog je odobren. Možeš se prijaviti ovdje:",
        actionLabel: "Prijavi se",
        url: message.url,
      });
    case "verification":
      return renderAhiEmail({
        subject: "Potvrdi email — AhiBizz",
        title: "Potvrda email adrese",
        intro: "Za potvrdu email adrese otvori link:",
        actionLabel: "Potvrdi email",
        url: message.url,
        note: "Ako nalog nije tvoj, zanemari ovu poruku.",
      });
    case "password-reset":
      return renderAhiEmail({
        subject: "Promjena lozinke — AhiBizz",
        title: "Promjena lozinke",
        intro: "Za promjenu lozinke otvori link:",
        actionLabel: "Promijeni lozinku",
        url: message.url,
        note: "Ako ovaj zahtjev nije tvoj, zanemari ovu poruku.",
      });
  }
}
