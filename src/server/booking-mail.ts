import type { CalendarKind } from "../lib/business-today";
import { entersBeforeOpening, openingState } from "../lib/opening";
import { readAuthConfiguration } from "./auth/config";
import { type BookingEmail, type BookingEmailSender, createSmtpSender } from "./auth/mail";
import {
  type BookingMailFacts,
  bookingMailDetails,
  bookingMailEvent,
  bookingMailMoment,
  bookingMailPath,
} from "./mail/booking";

/** A change a booking service has just committed, with the status it had before. */
export type BookingChange = Readonly<{
  category: CalendarKind;
  bookingId: string;
  /** The version the change wrote: the version of its account_activity row. */
  version: number;
  previousStatus: string | null;
}>;
export type BookingChangeNotifier = (change: BookingChange) => void;
type Query = { query: (text: string, values: unknown[]) => Promise<{ rows: unknown[] }> };

export type BookingMailRow = {
  id: string;
  action: string;
  owner_side: boolean;
  business_id: string;
  email: string;
  role: string;
  founder: boolean;
  approval: string;
  emailVerified: boolean;
  business_title: string | null;
  item: string | null;
  starts_at: Date | null;
  ends_at: Date | null;
  timezone: string | null;
  check_in: string | null;
  check_out: string | null;
};

/**
 * The one account_activity row the change made names its recipient, the other party (0048).
 * Only an approved account with a confirmed address that is not erased gets mail, and an owner
 * only while the business is still hers. There is no e-mail choice for bookings yet; the
 * phone's `push_bookings` choice is a separate channel and is not read here.
 */
const pendingMail = `SELECT a.id, a.action, a.owner_side, a.business_id, r.email,
    r.role, r.founder, r.approval, r."emailVerified",
    COALESCE(se.business_title, re.business_title, st.business_title) AS business_title,
    COALESCE(se.service_name, re.vehicle_name, st.unit_name) AS item,
    COALESCE(se.starts_at, re.starts_at) AS starts_at,
    COALESCE(se.ends_at, re.ends_at) AS ends_at,
    COALESCE(se.timezone, re.timezone, st.timezone) AS timezone,
    to_char(st.check_in, 'YYYY-MM-DD') AS check_in,
    to_char(st.check_out, 'YYYY-MM-DD') AS check_out
  FROM account_activity a
  JOIN auth_user r ON r.id = a.recipient_id
  LEFT JOIN booking_entry se ON a.kind = 'service' AND se.id = a.subject_id
  LEFT JOIN rental_booking re ON a.kind = 'rental' AND re.id = a.subject_id
  LEFT JOIN stay_booking st ON a.kind = 'stay' AND st.id = a.subject_id
  WHERE a.kind = $1 AND a.subject_id = $2 AND a.version = $3
    -- Sent again later ($4): a newer change has a mail of its own, and this one tells the old state.
    AND NOT ($4::boolean AND EXISTS (SELECT 1 FROM account_activity later
      WHERE later.kind = a.kind AND later.subject_id = a.subject_id AND later.version > a.version))
    AND r.approval = 'approved' AND r."emailVerified" AND r.erased_at IS NULL
    AND (NOT a.owner_side OR EXISTS (
      SELECT 1 FROM directory_business b
      WHERE b.id = a.business_id AND b.owner_user_id = a.recipient_id AND b.deleted_at IS NULL
    ))`;

function facts(category: CalendarKind, row: BookingMailRow): BookingMailFacts | null {
  if (!row.business_title || !row.item) return null;
  if (category === "stay") {
    if (!row.check_in || !row.check_out) return null;
    return {
      category,
      businessTitle: row.business_title,
      item: row.item,
      checkIn: row.check_in,
      checkOut: row.check_out,
    };
  }
  if (!row.starts_at || !row.ends_at || !row.timezone) return null;
  return {
    category,
    businessTitle: row.business_title,
    item: row.item,
    startsAt: new Date(row.starts_at),
    endsAt: new Date(row.ends_at),
    timezone: row.timezone,
  };
}

/** The mail a committed change sends, or null when it sends none. */
export function bookingMailFor(
  change: BookingChange,
  row: BookingMailRow,
  baseURL: string,
): BookingEmail | null {
  const event = bookingMailEvent(row.action, row.owner_side, change.previousStatus);
  const known = facts(change.category, row);
  if (!event || !known) return null;
  const day =
    known.category === "service"
      ? bookingMailMoment(known.startsAt, known.timezone).day
      : undefined;
  return {
    kind: "booking",
    to: row.email,
    url: new URL(bookingMailPath(change.category, event, row.business_id, day), baseURL).href,
    category: change.category,
    event,
    details: bookingMailDetails(known),
    mailId: row.id,
  };
}

/** A booking has no mail queue. While closed, only the administration gets an event's mail. */
export async function sendBookingMail(
  pool: Query,
  baseURL: string,
  send: BookingEmailSender,
  change: BookingChange,
  closed = openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed,
  again = false,
): Promise<"sent" | "none"> {
  const { rows } = await pool.query(pendingMail, [
    change.category,
    change.bookingId,
    change.version,
    again,
  ]);
  const row = rows[0] as BookingMailRow | undefined;
  if (!row || (closed && !entersBeforeOpening(row))) return "none";
  const message = bookingMailFor(change, row, baseURL);
  if (!message) return "none";
  await send(message);
  return "sent";
}

/**
 * Called by the booking services after their transaction has committed. The mail goes out in
 * the background: the person's request neither waits for it nor fails with it. A failed send is
 * logged by the SMTP sender without the address or any name, and tried again after one, five and
 * thirty minutes from the facts of that moment.
 * shortcut: the tries live in memory and a restart loses them; a queue table if that ever matters.
 */
const retryMinutes = [1, 5, 30];
export function bookingMailNotifier(pool: Query): BookingChangeNotifier {
  let ready: { baseURL: string; send: BookingEmailSender } | null | undefined;
  return (change) => {
    try {
      if (ready === undefined) {
        const config = readAuthConfiguration();
        ready = config ? { baseURL: config.baseURL, send: createSmtpSender(config.smtp) } : null;
      }
      if (!ready) return;
      const { baseURL, send } = ready;
      const attempt = (tried: number) => {
        sendBookingMail(pool, baseURL, send, change, undefined, tried > 0).catch(() => {
          console.error("Booking email was not sent.");
          const minutes = retryMinutes[tried];
          if (minutes) setTimeout(attempt, minutes * 60_000, tried + 1).unref();
        });
      };
      attempt(0);
    } catch {
      console.error("Booking email was not sent.");
    }
  };
}

/** Never lets a notifier's own fault reach the request that has already committed. */
export function announceBookingChange(
  notify: BookingChangeNotifier | undefined,
  change: BookingChange | null,
) {
  if (!notify || !change) return;
  try {
    notify(change);
  } catch {
    console.error("Booking email was not sent.");
  }
}
