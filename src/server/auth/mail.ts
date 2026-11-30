import path from "node:path";
import nodemailer from "nodemailer";
import type { CalendarKind } from "../../lib/business-today";
import type { OpeningVariant } from "../../lib/opening-mail";
import { supportEmail } from "../../lib/support-requests";
import { type BookingMailDetail, type BookingMailEvent, bookingMailContent } from "../mail/booking";
import { emailLogoCid, renderAhiEmail } from "../mail/layout";
import { approvalReviewContent, openingContent, preparedBusinesses } from "../mail/opening";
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
  /** The names of the businesses prepared for the person. */
  businesses: readonly string[];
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
type Outgoing =
  | AuthEmail
  | BookingEmail
  | ApprovalEmail
  | PreregistrationEmail
  | OpeningEmail
  | ApprovalReviewEmail;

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
  const now = Date.now();
  let window = failureWindows.get(safeKind);
  if (!window || now - window.since >= 60_000) {
    window = { since: now, count: 0 };
    failureWindows.set(safeKind, window);
  }
  if (window.count < 5) {
    window.count++;
    const smtp = (error ?? {}) as { code?: unknown; command?: unknown; responseCode?: unknown };
    // SMTP's response, message, envelope and stack may contain recipient details or secrets.
    console.error("auth_mail_delivery_failed", {
      kind: safeKind,
      stage,
      ...(stage === "smtp"
        ? {
            code: typeof smtp.code === "string" && smtpCodes.has(smtp.code) ? smtp.code : "OTHER",
            command:
              typeof smtp.command === "string" && smtpCommands.has(smtp.command)
                ? smtp.command
                : "OTHER",
            status:
              typeof smtp.responseCode === "number" &&
              Number.isInteger(smtp.responseCode) &&
              smtp.responseCode >= 400 &&
              smtp.responseCode <= 599
                ? smtp.responseCode
                : null,
          }
        : {}),
    });
  }
  return new AuthEmailDeliveryError();
}

export function guardedAuthEmailSender(baseURL: string, sender: AuthEmailSender): AuthEmailSender {
  return async (message) => {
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
      await sender(message);
    } catch (error) {
      if (error instanceof AuthEmailDeliveryError) throw error;
      throw deliveryFailure(message.kind, "smtp", error);
    }
  };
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
    case "preregistration":
      // No button and no link into the app: it is closed, and nothing is asked of the person.
      return renderAhiEmail({
        subject: "Tvoja pretprijava je zabilježena — AhiBizz",
        title: "Pretprijava je zabilježena",
        // The subject and the heading already say it is recorded; the first line says what was
        // prepared.
        intro: preparedBusinesses(message.businesses),
        paragraphs: [
          "Aplikacija još nije otvorena. Javit ćemo ti se emailom kada se otvori.",
          "Do tada ne trebaš ništa raditi.",
        ],
        url: message.url,
        note: `Ako želiš da obrišemo tvoje podatke, piši na ${supportEmail}.`,
      });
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
