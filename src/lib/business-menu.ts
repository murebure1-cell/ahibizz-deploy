/**
 * A business's menu and the origin of its meat, as the owner states them (migration 0061). Since
 * 0121's round a dish may carry a group, a description, a gallery picture and its own meat, and a
 * supplier may be a business on AhiBizz. All of it is optional: a row from before has none.
 */
export type MeatSource = {
  kind: string;
  supplier: string;
  /** The supplier's business on AhiBizz, when the owner picked one. */
  supplierBusinessId?: string | null;
  /**
   * Computed on read, never stored or sent: a confirmed partnership stands with that business.
   * A statement about a supplier; not a Halal certificate and not a verification.
   */
  confirmed?: boolean;
};
export type MenuItem = {
  name: string;
  priceCents: number | null;
  group?: string;
  description?: string;
  /** A slot of the business gallery, 1 to 8. */
  photoSlot?: number;
  meat?: MeatSource;
};
/** "PDF ili slike" (0121): up to eight pictures or one PDF, never both. */
export type MenuFile = {
  kind: "images" | "pdf";
  pages: { page: number; version: number }[];
} | null;
export type BusinessMenu = {
  items: MenuItem[];
  meat: MeatSource[];
  version: number;
  file?: MenuFile;
};

export const menuLimits = {
  items: 60,
  meat: 12,
  name: 80,
  kind: 40,
  supplier: 80,
  group: 40,
  description: 120,
  filePages: 8,
  pdfBytes: 5 * 1024 * 1024,
} as const;

const businessId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length >= 1 && trimmed.length <= max ? trimmed : null;
}
/** An optional text: absent or null is none, anything else must be a valid one. */
function optional(value: unknown, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  const read = text(value, max);
  if (!read) throw new Error("INVALID_MENU");
  return read;
}
function meatSource(raw: unknown): MeatSource {
  const row = raw as Record<string, unknown> | null;
  const kind = text(row?.kind, menuLimits.kind);
  const supplier = text(row?.supplier, menuLimits.supplier);
  const id = row?.supplierBusinessId;
  if (
    !kind ||
    !supplier ||
    !(id === undefined || id === null || (typeof id === "string" && businessId.test(id)))
  )
    throw new Error("INVALID_MENU");
  // `confirmed` is never read from input: the server computes it (server/business-menu.ts).
  return {
    kind,
    supplier,
    ...(typeof id === "string" ? { supplierBusinessId: id.toLowerCase() } : {}),
  };
}

/** Reads and normalises a menu; throws on anything that is not one. */
export function readBusinessMenu(value: unknown): Omit<BusinessMenu, "version" | "file"> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_MENU");
  const input = value as Record<string, unknown>;
  if (!Array.isArray(input.items) || !Array.isArray(input.meat)) throw new Error("INVALID_MENU");
  if (input.items.length > menuLimits.items || input.meat.length > menuLimits.meat)
    throw new Error("INVALID_MENU");
  const items = input.items.map((raw) => {
    const row = raw as Record<string, unknown> | null;
    const name = text(row?.name, menuLimits.name);
    const price = row?.priceCents;
    const slot = row?.photoSlot;
    if (
      !name ||
      !(
        price === null ||
        (Number.isSafeInteger(price) && (price as number) >= 0 && (price as number) <= 10_000_000)
      ) ||
      !(
        slot === undefined ||
        slot === null ||
        (Number.isInteger(slot) && (slot as number) >= 1 && (slot as number) <= 8)
      )
    )
      throw new Error("INVALID_MENU");
    const group = optional(row?.group, menuLimits.group);
    const description = optional(row?.description, menuLimits.description);
    return {
      name,
      priceCents: price as number | null,
      ...(group ? { group } : {}),
      ...(description ? { description } : {}),
      ...(typeof slot === "number" ? { photoSlot: slot } : {}),
      ...(row?.meat === undefined || row.meat === null ? {} : { meat: meatSource(row.meat) }),
    };
  });
  return { items, meat: input.meat.map(meatSource) };
}

/** A PDF starts with "%PDF-"; nothing else is taken as one. */
export function isPdf(bytes: Uint8Array): boolean {
  return bytes.length >= 5 && String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";
}

/** "7 KM", "16,50 KM". */
export function menuPrice(cents: number): string {
  const whole = Math.floor(cents / 100);
  const rest = cents % 100;
  return `${whole}${rest ? `,${String(rest).padStart(2, "0")}` : ""} KM`;
}

/** Parses what an owner types as a price: "7", "16,50", "16.5 KM"; empty is no price. */
export function parseMenuPrice(value: string): number | null | undefined {
  const cleaned = value.replace(/km/i, "").trim().replace(",", ".");
  if (!cleaned) return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(cleaned)) return undefined;
  return Math.round(Number(cleaned) * 100);
}
