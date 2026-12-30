import type { BookingSlot, PublicBookingConfiguration } from "../lib/booking";
import { dateKey } from "../lib/booking-time";
import { businessLocalTime, businessTimeLabel } from "../lib/business-details";
import { getBookingService } from "./booking/service";
import { type Database, getDatabase } from "./db";
import { publicBusinessWhere } from "./directory/public-rule";
import { dto, inCity, publicColumns, publicDto, type Row } from "./directory/read-service";
import type { PublicDirectoryBusiness } from "./directory/types";
import { shareReads } from "./shared-read";

/** A free appointment today at a published business, for the card beside the home's search. */
export type HomeFreeSlot = {
  business: PublicDirectoryBusiness;
  startsAt: string;
  /** The start on the business's own clock, "14:30". */
  time: string;
  timezone: string;
};

/** How many bookable businesses the home asks before it gives up on the card. */
export const homeFreeSlotCandidates = 3;

type SlotReader = {
  publicConfig(businessId: string): Promise<PublicBookingConfiguration>;
  slots(businessId: string, input: unknown): Promise<{ timezone: string; slots: BookingSlot[] }>;
};

/** The first slot that has not started yet; the slots come in order of time. */
export function firstSlotToday(slots: readonly BookingSlot[], now: Date): BookingSlot | null {
  const instant = now.getTime();
  if (!Number.isFinite(instant)) return null;
  return (
    slots
      .filter((slot) => Number.isFinite(Date.parse(slot.startsAt)))
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      .find((slot) => Date.parse(slot.startsAt) > instant) ?? null
  );
}

/**
 * Up to three published businesses whose booking is on, with a window and an active offered
 * service: the newest first and the featured ones last, so the card beside the hero does not
 * repeat a business the mosaic already shows. The booking service then reads each one's
 * slots for today as the public booking form does, so nothing here invents a time.
 */
export async function readFreeSlotCandidates(
  database: Pick<Database, "query">,
  {
    laterIds = [],
    place = "",
    blockViewer = null,
  }: { laterIds?: readonly string[]; place?: string; blockViewer?: string | null },
): Promise<PublicDirectoryBusiness[]> {
  const values: unknown[] = [];
  const later = values.push(laterIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id)));
  const filters = [
    publicBusinessWhere,
    "s.enabled",
    "jsonb_array_length(s.windows) > 0",
    "EXISTS (SELECT 1 FROM booking_service bs WHERE bs.business_id = b.id AND bs.id = ANY(s.service_ids) AND bs.active)",
  ];
  if (place) filters.push(inCity("b.city", place, values));
  // The same rule as the home rows and counts: an owner the viewer blocked is not offered.
  if (blockViewer)
    filters.push(
      `NOT EXISTS (SELECT 1 FROM people_block pb WHERE pb.actor_id=$${values.push(blockViewer)} AND pb.target_id=b.owner_user_id AND pb.blocked)`,
    );
  const limit = values.push(homeFreeSlotCandidates);
  const result = await database.query(
    `SELECT ${publicColumns}
       FROM directory_business b
       JOIN auth_user u ON u.id = b.owner_user_id
       JOIN booking_settings s ON s.business_id = b.id
      WHERE ${filters.join(" AND ")}
      ORDER BY (b.id = ANY($${later}::uuid[])) ASC, b.published_at DESC NULLS LAST, b.id DESC
      LIMIT $${limit}`,
    values,
  );
  return (result.rows as Row[]).map((row) => publicDto(dto(row)));
}

/** The first free slot today among the candidates, or null; any failure leaves the card out. */
export async function findFreeSlot(
  candidates: readonly PublicDirectoryBusiness[],
  booking: SlotReader,
  now: Date,
): Promise<HomeFreeSlot | null> {
  for (const business of candidates) {
    try {
      const config = await booking.publicConfig(business.id);
      const service = config.enabled ? config.services[0] : undefined;
      if (!service) continue;
      const day = await booking.slots(business.id, {
        serviceId: service.id,
        date: dateKey(now, config.timezone),
      });
      const slot = firstSlotToday(day.slots, now);
      const local = slot ? businessLocalTime(day.timezone, new Date(slot.startsAt)) : null;
      if (!slot || !local) continue;
      return {
        business,
        startsAt: slot.startsAt,
        time: businessTimeLabel(local.minute),
        timezone: day.timezone,
      };
    } catch {}
  }
  return null;
}

export async function homeFreeSlot({
  laterIds = [],
  place = "",
  blockViewer = null,
  database = shareReads(getDatabase()),
  booking = getBookingService(),
  now = new Date(),
}: {
  laterIds?: readonly string[];
  place?: string;
  blockViewer?: string | null;
  database?: Pick<Database, "configured" | "query">;
  booking?: SlotReader | null;
  now?: Date;
} = {}): Promise<HomeFreeSlot | null> {
  try {
    if (!booking || !database.configured()) return null;
    const candidates = await readFreeSlotCandidates(database, { laterIds, place, blockViewer });
    return await findFreeSlot(candidates, booking, now);
  } catch {
    return null;
  }
}
