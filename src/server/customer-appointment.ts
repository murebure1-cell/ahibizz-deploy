import type { PoolClient } from "pg";
import type { AppointmentKind, CustomerAppointment } from "../lib/customer-appointment";
import { publicBusinessWhere } from "./directory/read-service";

const instant = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/** Where the business stands, read only while its profile is public. */
const place = `LEFT JOIN LATERAL (
    SELECT b.id, b.address_line, b.city, b.latitude, b.longitude, c.name AS category_name
      FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
      LEFT JOIN directory_category c ON c.id = b.category_id
     WHERE b.id = e.business_id AND ${publicBusinessWhere}
  ) p ON true`;
const placeColumns = `p.id IS NOT NULL AS open, p.address_line AS "addressLine", p.city, p.latitude, p.longitude,
  p.category_name AS "categoryName"`;

/** A service and a vehicle name no guests and carry no rule of the business. */
const noStayColumns = `NULL::smallint AS adults, NULL::smallint AS children,
      NULL::smallint AS "cancelDays", NULL::text AS "cancelNote"`;

const queries: Record<AppointmentKind, string> = {
  service: `SELECT e.id, e.status, e.version, e.business_id AS "businessId", e.business_title AS "businessTitle",
      e.service_name AS name, ${instant("e.starts_at")} AS "startsAt", ${instant("e.ends_at")} AS "endsAt",
      e.timezone, e.price_minor::text AS amount, e.duration_minutes AS "durationMinutes",
      e.staff_name AS "staffName", e.women_only AS "womenOnly", ${noStayColumns}, ${placeColumns}
    FROM booking_entry e ${place}
    WHERE e.id = $2 AND e.customer_user_id = $1 AND e.kind = 'customer'`,
  rental: `SELECT e.id, e.status, e.version, e.business_id AS "businessId", e.business_title AS "businessTitle",
      e.vehicle_name AS name, ${instant("e.starts_at")} AS "startsAt", ${instant("e.ends_at")} AS "endsAt",
      e.timezone, e.total_minor::text AS amount, NULL::integer AS "durationMinutes",
      NULL::text AS "staffName", false AS "womenOnly", ${noStayColumns}, ${placeColumns}
    FROM rental_booking e ${place}
    WHERE e.id = $2 AND e.customer_id = $1 AND e.kind = 'customer'`,
  stay: `SELECT e.id, e.status, e.version, e.business_id AS "businessId", e.business_title AS "businessTitle",
      e.unit_name AS name, to_char(e.check_in,'YYYY-MM-DD') AS "startsAt", to_char(e.check_out,'YYYY-MM-DD') AS "endsAt",
      e.timezone, e.total_minor::text AS amount, NULL::integer AS "durationMinutes",
      NULL::text AS "staffName", false AS "womenOnly", e.adults, e.children,
      e.cancel_days AS "cancelDays", e.cancel_note AS "cancelNote", ${placeColumns}
    FROM stay_booking e ${place}
    WHERE e.id = $2 AND e.customer_id = $1 AND e.kind = 'customer'`,
};

type Row = Omit<CustomerAppointment, "kind" | "amountMinor" | "place" | "guests" | "cancelRule"> & {
  amount: string;
  adults: number | null;
  children: number | null;
  cancelDays: number | null;
  cancelNote: string | null;
  open: boolean;
  addressLine: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  categoryName: string | null;
};

/**
 * One appointment, rental or stay for its own screen, read for the person who asked for it and
 * for nobody else: another account's id finds nothing, and so does a period the owner closed by
 * hand. The appointment keeps the names it was sent with; the address and the point on the map
 * come from the business as it is now, and only while its profile is public. Nothing is changed,
 * and the rules of cancelling stay with the services that hold them.
 */
export async function readCustomerAppointment(
  client: PoolClient,
  customerId: string,
  kind: AppointmentKind,
  id: string,
): Promise<CustomerAppointment | null> {
  const { rows } = await client.query<Row>(queries[kind], [customerId, id]);
  const row = rows[0];
  if (!row) return null;
  const {
    amount,
    open,
    addressLine,
    city,
    latitude,
    longitude,
    categoryName,
    adults,
    children,
    cancelDays,
    cancelNote,
    ...entry
  } = row;
  return {
    ...entry,
    kind,
    amountMinor: Number(amount),
    womenOnly: entry.womenOnly === true,
    guests: adults === null ? null : { adults, children: children ?? 0 },
    cancelRule: cancelDays === null ? null : { days: cancelDays, note: cancelNote },
    place: open ? { addressLine, city, latitude, longitude, categoryName } : null,
  };
}
