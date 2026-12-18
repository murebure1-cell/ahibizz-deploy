import type { PoolClient } from "pg";
import type { RequestAddon } from "../lib/offer-items";
import { AccountAccessError } from "./auth/accounts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The add-on ids of a request: absent stays absent (so an older request keeps its idempotency
 * fingerprint), an empty list is the same as absent, at most 20 different ids.
 */
export function addonIdsInput(value: unknown, invalid: () => never): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 20) invalid();
  const ids = value.map((id) => {
    if (typeof id !== "string" || !uuid.test(id)) invalid();
    return id.toLowerCase();
  });
  if (new Set(ids).size !== ids.length) invalid();
  return ids.length ? ids : undefined;
}

/** How many times an add-on's price counts over a request's time: a piece once, else per started hour or day. */
export function addonQuantity(
  unit: RequestAddon["priceUnit"],
  startsAt: string,
  endsAt: string,
): number {
  if (unit === "piece") return 1;
  const ms = Math.max(0, Date.parse(endsAt) - Date.parse(startsAt));
  return Math.max(1, Math.ceil(ms / (unit === "hour" ? 3_600_000 : 86_400_000)));
}

/**
 * The chosen add-ons as the request keeps them. Each must be an enabled add-on of the business that
 * goes with this vehicle, stay unit or service; otherwise the guest is told the offer changed.
 */
export async function chosenAddons(
  client: Pick<PoolClient, "query">,
  businessId: string,
  targetId: string,
  ids: string[] | undefined,
  startsAt: string,
  endsAt: string,
): Promise<RequestAddon[]> {
  if (!ids?.length) return [];
  const { rows } = await client.query<{
    id: string;
    name: string;
    priceMinor: number;
    priceUnit: RequestAddon["priceUnit"];
  }>(
    `SELECT id,name,price_minor AS "priceMinor",price_unit AS "priceUnit" FROM business_offer_item
     WHERE business_id=$1 AND kind='addon' AND enabled AND $2::uuid=ANY(applies_to) AND id=ANY($3::uuid[])
     FOR SHARE`,
    [businessId, targetId, ids],
  );
  if (rows.length !== ids.length) throw new AccountAccessError(409, "ADDON_UNAVAILABLE");
  return ids.map((id) => {
    const row = rows.find((r) => r.id === id) as (typeof rows)[number];
    const quantity = addonQuantity(row.priceUnit, startsAt, endsAt);
    return { ...row, quantity, totalMinor: row.priceMinor * quantity };
  });
}

export function addonsTotal(addons: RequestAddon[]): number {
  return addons.reduce((sum, addon) => sum + addon.totalMinor, 0);
}
