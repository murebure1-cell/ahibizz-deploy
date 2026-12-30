import { businessBadgesProjection } from "../badges/projection";
import { businessMediaProjection } from "../business-media/service";
import type { Database } from "../db";
import { getDatabase } from "../db";
import { activePromotionSql, placedSql, viewerCountrySql } from "../promotions/read";
import { businessReviewsProjection } from "../reviews/projection";
import { shareReads } from "../shared-read";
import { publicBusinessWhere } from "./public-rule";
import {
  type BusinessFields,
  DirectoryAccessError,
  type DirectoryBusiness,
  type DirectoryCategory,
  fail,
  type PublicDirectoryBusiness,
} from "./types";
import { businessKeys, object, pageInput, uuid } from "./validation";

export type DirectoryReadDatabase = Pick<Database, "query">;
export type MapPinRow = {
  id: string;
  title: string;
  city: string | null;
  countryCode: string | null;
  latitude: number | string;
  longitude: number | string;
  media: DirectoryBusiness["media"];
  categoryName: string | null;
  subcategoryName: string | null;
  verified: boolean;
  /** "Prvi u blizini" (0085): the pin stands out on the map. */
  sponsored: boolean;
  details: DirectoryBusiness["details"];
  reviews: DirectoryBusiness["reviews"];
};
type PromotionFilter = boolean | "category" | "all";
type ListOptions = {
  maximumPageSize?: number;
  newestFirst?: boolean;
  /** A home row's sources: a business in any of these categories or subcategories. */
  anyCategory?: {
    categoryIds: readonly string[];
    subcategoryIds: readonly string[];
    /** Main categories that count only for a business without a subcategory. */
    bareCategoryIds?: readonly string[];
  };
};

export const columnMap: Record<keyof BusinessFields, string> = {
  title: "title",
  categoryId: "category_id",
  subcategoryId: "subcategory_id",
  extraSubcategoryIds: "extra_subcategory_ids",
  description: "description",
  contactEmail: "contact_email",
  contactPhone: "contact_phone",
  websiteUrl: "website_url",
  addressLine: "address_line",
  city: "city",
  countryCode: "country_code",
  latitude: "latitude",
  longitude: "longitude",
};
export const publicColumns = [
  "b.id",
  'b.owner_user_id AS "ownerId"',
  ...businessKeys.map((key) => `b.${columnMap[key]} AS "${key}"`),
  "b.status",
  "b.version",
  "b.is_verified AS verified",
  // The owner's own statement; it is read apart from verification, package and promotion.
  'b.sister_led AS "sisterLed"',
  // Also the owner's own statement (migration 0074): not a verification, never from a package.
  'b.women_only_service AS "womenOnlyService"',
  "FALSE AS featured",
  // The owner's paid package marks the card (canvas ProfilPaketi); Basic and owners carry none.
  `(SELECT p.package FROM account_package p JOIN auth_user pu ON pu.id=p.user_id
     WHERE p.user_id=b.owner_user_id AND p.package IN ('startup','business') AND pu.role='member') AS "ownerPackage"`,
  'b.created_at AS "createdAt"',
  'b.updated_at AS "updatedAt"',
  'b.published_at AS "publishedAt"',
  'b.archived_at AS "archivedAt"',
  `${businessMediaProjection} AS media`,
  businessReviewsProjection("b"),
  // Achievement badges the business holds (migration 0114): never a verification, never bought.
  businessBadgesProjection("b"),
  // Breaks and closures (migration 0117) ride inside details: "open now" depends on them.
  `(SELECT jsonb_build_object('timezone', d.timezone, 'hours', d.hours, 'amenities', d.amenities, 'breaks', d.breaks, 'closures', d.closures) FROM directory_business_details d WHERE d.business_id = b.id) AS details`,
].join(", ");
export const columns = [
  publicColumns,
  // Owner and administration only (migration 0071); the public reads never see the mark.
  "b.suspended_at IS NOT NULL AS suspended",
  'b.editorial_revision AS "editorialRevision"',
  `EXISTS (SELECT 1 FROM directory_business_image_proposal ip WHERE ip.business_id=b.id) AS "pendingMedia"`,
  `(SELECT a.action FROM directory_moderation_audit a WHERE a.business_id=b.id AND a.action IN ('approve-changes','reject-changes') AND a.next_version=b.version LIMIT 1) AS "revisionDecision"`,
  `(SELECT a.reason FROM directory_moderation_audit a WHERE a.business_id=b.id AND a.action='reject-changes' AND a.next_version=b.version) AS "revisionRejection"`,
  `EXISTS (SELECT 1 FROM stay_unit su WHERE su.business_id=b.id AND su.archived_at IS NULL) AS "hasStayUnits"`,
  `EXISTS (SELECT 1 FROM rental_vehicle rv WHERE rv.business_id=b.id AND rv.archived_at IS NULL) AS "hasRentalVehicles"`,
  `(SELECT jsonb_build_object('reason', a.reason, 'createdAt', a.created_at, 'version', b.version) FROM directory_moderation_audit a WHERE b.status = 'draft' AND a.business_id = b.id AND a.action = 'moderate' AND a.next_status = 'draft' AND a.next_version <= b.version AND (a.next_version = b.version OR (SELECT count(*) FROM directory_ownership_transfer ot WHERE ot.business_id=b.id AND ot.previous_version>=a.next_version AND ot.result_version<=b.version)=b.version-a.next_version) AND a.reason IS NOT NULL ORDER BY a.created_at DESC, a.id DESC LIMIT 1) AS "moderationReturn"`,
].join(", ");
export type Row = Omit<
  DirectoryBusiness,
  "createdAt" | "updatedAt" | "publishedAt" | "archivedAt" | "suspended"
> & {
  suspended?: boolean;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
  archivedAt: Date | null;
};
export function dto(row: Row): DirectoryBusiness {
  const { suspended, ...rest } = row;
  return {
    ...rest,
    subcategoryIds: [row.subcategoryId, ...(row.extraSubcategoryIds ?? [])].filter(
      (id): id is string => typeof id === "string",
    ),
    ...(suspended ? { suspended: true as const } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    moderationReturn: row.moderationReturn
      ? {
          ...row.moderationReturn,
          createdAt: new Date(row.moderationReturn.createdAt).toISOString(),
        }
      : null,
  };
}
/**
 * A business as anyone reads it in a list. The e-mail stays on the business's own page, so no list
 * hands out everybody's address; the key stays because installed apps expect it.
 */
export function publicDto(value: DirectoryBusiness): PublicDirectoryBusiness {
  const {
    editorialRevision: _revision,
    pendingMedia: _pendingMedia,
    revisionDecision: _decision,
    revisionRejection: _rejection,
    ownerId: _owner,
    status: _status,
    version: _version,
    archivedAt: _archived,
    updatedAt: _updated,
    moderationReturn: _moderationReturn,
    hasRentalVehicles: _hasRentalVehicles,
    hasStayUnits: _hasStayUnits,
    suspended: _suspended,
    ...publicValue
  } = value;
  return { ...publicValue, contactEmail: null };
}
export async function safeRead<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof DirectoryAccessError) throw error;
    throw new DirectoryAccessError(503, "DIRECTORY_UNAVAILABLE");
  }
}

// PostgreSQL and the query use the same Bosnian transliteration, including Đ → Dj.
export function foldedSearch(column: string) {
  return `translate(replace(replace(normalize(${column}, NFC),'Đ','Dj'),'đ','dj'),'ČĆŠŽčćšž','CCSZccsz')`;
}
/** The same for a plain column: normalizing is the slow part, and stored text rarely needs it. */
function foldedColumn(column: string) {
  return foldedSearch(column).replace(
    `normalize(${column}, NFC)`,
    `CASE WHEN ${column} IS NFC NORMALIZED THEN ${column} ELSE normalize(${column}, NFC) END`,
  );
}
const folded = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[đĐ]/g, "dj")
    .replace(/[čćČĆ]/g, "c")
    .replace(/[šŠ]/g, "s")
    .replace(/[žŽ]/g, "z");
export function searchPattern(text: string) {
  return `%${folded(text).replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}
const literal = (text: string) =>
  folded(text).replace(/[^\p{L}\p{N}]/gu, (character) => `\\${character}`);
/** The word on its own, with room for a Bosnian ending: "restoran" finds "restorane". */
export function wordPattern(word: string) {
  return `(^|[^[:alnum:]])${literal(word)}[[:alpha:]]{0,2}($|[^[:alnum:]])`;
}
/**
 * The one rule for a chosen city, folded as the search is: the place carries that name, alone or
 * with more after it. "Sarajevo" finds "Sarajevo - Ilidža", never "Istočno Sarajevo".
 */
export function inCity(column: string, city: string, values: unknown[]) {
  const pattern = values.push(`^${literal(city.trim())}($|[^[:alpha:]])`);
  return `${foldedSearch(`btrim(${column})`)} ~* $${pattern}`;
}

/** What a private list searches: the fields, their waiting changes and the owner's name and address. */
export const privateSearchable =
  "concat_ws(' ',b.title,b.city,b.description,b.editorial_revision#>>'{fields,title}',b.editorial_revision#>>'{fields,city}',b.editorial_revision#>>'{fields,description}',(SELECT concat_ws(' ',u.name,u.email) FROM auth_user u WHERE u.id=b.owner_user_id))";
/** Every word of the query must match, as the private lists search. */
export function privateSearchWords(q: string): string[] {
  return [...new Set(q.split(/\s+/).filter(Boolean).map(searchPattern))];
}

export async function listDirectory(
  database: DirectoryReadDatabase,
  input: unknown,
  condition: string,
  parameters: unknown[],
  publicOnly = false,
  featuredOnly: PromotionFilter = false,
  checkedAt?: Date,
  blockViewer?: string | null,
  options: ListOptions = {},
) {
  const {
    page,
    pageSize: requestedSize,
    categoryId,
    subcategoryId,
    status,
    q,
    city,
    nearby,
    openNow,
    sisterLed,
    womenOnlyService,
  } = pageInput(input, publicOnly);
  const pageSize = Math.min(requestedSize, options.maximumPageSize ?? requestedSize);
  const filters = [condition, "b.deleted_at IS NULL"],
    values = [...parameters];
  let viewer: string | null = null;
  if (publicOnly && blockViewer) {
    const actor = values.push(blockViewer);
    viewer = `$${actor}`;
    filters.push(
      `NOT EXISTS (SELECT 1 FROM people_block pb WHERE pb.actor_id=$${actor} AND pb.target_id=b.owner_user_id AND pb.blocked)`,
    );
  }
  if (!publicOnly && status === undefined) filters.push("b.status <> 'archived'");
  for (const [column, value] of [
    ["b.category_id", categoryId],
    ["b.status", status],
  ] as const)
    if (value) filters.push(`${column} = $${values.push(value)}`);
  // A subcategory finds the businesses that chose it as their main one or as one more (0089).
  if (subcategoryId) {
    const sub = values.push(subcategoryId);
    filters.push(`(b.subcategory_id = $${sub} OR $${sub} = ANY(b.extra_subcategory_ids))`);
  }
  const anyCategory = publicOnly ? options.anyCategory : undefined;
  if (anyCategory) {
    const main = values.push(anyCategory.categoryIds),
      sub = values.push(anyCategory.subcategoryIds),
      bare = values.push(anyCategory.bareCategoryIds ?? []);
    filters.push(
      `(b.category_id = ANY($${main}::uuid[]) OR b.subcategory_id = ANY($${sub}::uuid[]) OR b.extra_subcategory_ids && $${sub}::uuid[] OR (b.subcategory_id IS NULL AND b.category_id = ANY($${bare}::uuid[])))`,
    );
  }
  const publicationOrder = "b.published_at DESC NULLS LAST, b.id DESC";
  let order = options.newestFirst ? publicationOrder : "b.created_at DESC, b.id DESC";
  if (q) {
    const terms = [...new Set(q.split(/\s+/))];
    const index = values.push(terms.map(searchPattern));
    if (publicOnly) {
      // A word may stand anywhere in the name, the city or a category. In the description and in
      // reels it has to be the word itself or a close form of it: "auto" is not "automatizacija".
      const whole = values.push(terms.map(wordPattern));
      // The categories and reels that carry a word are found once, not again for every business.
      const named = terms.map((_, term) => {
        const part = `($${index}::text[])[${term + 1}]`;
        const found = `ARRAY(SELECT c.id FROM directory_category c WHERE ${foldedColumn("c.name")} ILIKE ${part})`;
        return `(${foldedColumn("b.title")} ILIKE ${part} OR ${foldedColumn("b.city")} ILIKE ${part} OR b.category_id = ANY(${found}) OR b.subcategory_id = ANY(${found}) OR b.extra_subcategory_ids && ${found}) IS TRUE`;
      });
      for (const [term, inName] of named.entries()) {
        const word = `($${whole}::text[])[${term + 1}]`;
        filters.push(
          `(${inName} OR ${foldedColumn("b.description")} ~* ${word} OR b.id = ANY(ARRAY(SELECT r.business_id FROM business_reel r JOIN directory_business o ON o.id=r.business_id AND o.owner_user_id=r.submitted_by WHERE r.status='published' AND ${foldedSearch("concat_ws(' ',r.title,r.caption)")} ~* ${word})))`,
        );
      }
      // The name first, then the city and category, then what only the description tells.
      order = `(${named.join(" AND ")}) DESC, ${order}`;
    } else filters.push(`${foldedSearch(privateSearchable)} ILIKE ALL ($${index}::text[])`);
    order = `(${foldedColumn("b.title")} ILIKE ALL ($${index}::text[])) DESC, ${order}`;
  }
  if (city) filters.push(inCity("b.city", city, values));
  if (sisterLed) filters.push("b.sister_led");
  if (womenOnlyService) filters.push("b.women_only_service");
  if (openNow) {
    const instant = values.push(checkedAt ?? new Date());
    // The rule of `hoursNow` (lib/business-hours.ts). The stored week starts on Monday and a night
    // is split across both days: its part after midnight is closed also when it began on a day off.
    filters.push(`EXISTS (
      SELECT 1 FROM directory_business_details d
      CROSS JOIN LATERAL (SELECT $${instant}::timestamptz AT TIME ZONE d.timezone AS local_time) zone
      CROSS JOIN LATERAL (SELECT zone.local_time::date AS day, EXTRACT(ISODOW FROM zone.local_time)::int AS weekday,
        (EXTRACT(HOUR FROM zone.local_time) * 60 + EXTRACT(MINUTE FROM zone.local_time))::int AS minute) clock
      CROSS JOIN LATERAL jsonb_to_recordset(d.hours -> (clock.weekday - 1) -> 'windows')
        AS win("startMinute" int, "endMinute" int)
      LEFT JOIN LATERAL jsonb_to_record(d.hours -> ((clock.weekday + 5) % 7) -> 'windows' -> -1)
        AS evening("startMinute" int, "endMinute" int) ON win."startMinute" = 0 AND win."endMinute" < 1440
      WHERE d.business_id = b.id AND win."startMinute" <= clock.minute AND win."endMinute" > clock.minute
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_to_recordset(d.breaks) AS pause(weekdays jsonb, "startMinute" int, "endMinute" int)
          WHERE pause.weekdays @> to_jsonb(clock.weekday)
            AND pause."startMinute" <= clock.minute AND pause."endMinute" > clock.minute)
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_to_recordset(d.closures) AS closure("from" date, "to" date)
          WHERE closure."from" <= clock.day AND closure."to" >= clock.day - CASE
            WHEN evening."endMinute" = 1440 AND win."endMinute" <= evening."startMinute" THEN 1 ELSE 0 END)
    )`);
  }
  if (nearby) {
    const latitude = values.push(nearby.latitude),
      longitude = values.push(nearby.longitude),
      radius = values.push(nearby.radiusKm);
    // Clamp floating-point drift at antipodes/poles; sine handles the date-line wrap.
    const distance = `6371.0 * 2 * ASIN(SQRT(LEAST(1.0, GREATEST(0.0, POWER(SIN(RADIANS(b.latitude - $${latitude}::double precision) / 2), 2) + COS(RADIANS($${latitude}::double precision)) * COS(RADIANS(b.latitude)) * POWER(SIN(RADIANS(b.longitude - $${longitude}::double precision) / 2), 2)))))`;
    filters.push("b.latitude IS NOT NULL AND b.longitude IS NOT NULL");
    filters.push(`(${distance}) <= $${radius}::double precision`);
    order = `(${distance}) ASC, b.id ASC`;
  }
  const home = activePromotionSql("b", "home");
  // In a list of one place every reach counts; elsewhere the world's and the viewer's country's.
  const category = activePromotionSql(
    "b",
    "category",
    nearby || city ? undefined : viewerCountrySql(viewer),
  );
  const local = activePromotionSql("b", "nearby");
  const all = `(${home} OR ${category} OR ${local})`;
  let highlighted = home;
  if (publicOnly) {
    // "Prvi u pretrazi" (0085): first in every public list; a place of the category or of the
    // city below goes before it where it applies.
    if (!featuredOnly && !options.newestFirst) order = `(${home}) DESC, ${order}`;
    else if (options.newestFirst) highlighted = "FALSE";
    if (categoryId || subcategoryId || anyCategory || featuredOnly === "category") {
      highlighted = `(${highlighted} OR ${category})`;
      order = `(${category}) DESC, ${order}`;
    }
    if (nearby || city) {
      highlighted = `(${highlighted} OR ${local})`;
      order = `(${local}) DESC, ${order}`;
    }
    if (featuredOnly) {
      filters.push(featuredOnly === "category" ? category : featuredOnly === "all" ? all : home);
      highlighted = "TRUE";
      // Keep pages consistent while a featured rail appends more results.
      order = publicationOrder;
    }
  }
  // A paid place carries the label "Sponzorisano" (owner 2026-12-07), never "Istaknuto", which
  // is the administration's own choice (home-featured.ts).
  let selectedColumns = publicOnly
    ? `${publicColumns}, (${highlighted}) AS sponsored, ${placedSql("b")} AS placed`
    : columns;
  if (publicOnly && (nearby || city)) selectedColumns += `, (${local}) AS "localFeatured"`;
  const fromWhere = `FROM directory_business b ${publicOnly ? "JOIN auth_user u ON u.id = b.owner_user_id" : ""} WHERE ${filters.join(" AND ")}`;
  // These chips promise a number of matches above the list.
  const counted = openNow || sisterLed || womenOnlyService;
  if (counted) selectedColumns += ', COUNT(*) OVER()::int AS "matchCount"';
  const limitIndex = values.push(pageSize + 1),
    offsetIndex = values.push((page - 1) * pageSize);
  const result = await database.query(
    `SELECT ${selectedColumns} ${fromWhere} ORDER BY ${order} LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    values,
  );
  const items = (result.rows as (Row & { matchCount?: number })[])
    .slice(0, pageSize)
    .map(({ matchCount: _count, placed, ...row }) => dto(placed ? { ...row, placed } : row));
  let total: number | undefined;
  if (counted) {
    total = Number(result.rows[0]?.matchCount ?? 0);
    if (page > 1 && !result.rows.length) {
      const count = await database.query(
        `SELECT COUNT(*)::int AS total ${fromWhere}`,
        values.slice(0, -2),
      );
      total = Number(count.rows[0]?.total ?? 0);
    }
  }
  return {
    items,
    page,
    pageSize,
    hasMore: result.rows.length > pageSize,
    ...(total !== undefined ? { total } : {}),
  };
}

/** Public queries require only the configured database, never an auth or mail service. */
export function createPublicDirectoryService({
  database,
  now = () => new Date(),
}: {
  database: DirectoryReadDatabase;
  now?: () => Date;
}) {
  function queryPublic(
    input: unknown,
    featuredOnly: PromotionFilter = false,
    blockViewer?: string | null,
    options?: ListOptions,
  ) {
    return safeRead(async () => {
      const checkedAt = now();
      const result = await listDirectory(
        database,
        input,
        publicBusinessWhere,
        [],
        true,
        featuredOnly,
        checkedAt,
        blockViewer,
        options,
      );
      return {
        ...result,
        checkedAt: checkedAt.toISOString(),
        items: result.items.map(publicDto),
      };
    });
  }
  return {
    categories: () =>
      safeRead(async () => ({
        categories: (
          await database.query(
            `SELECT c.id, c.name, c.slug, c.parent_id AS "parentId",
                    (c.vehicle_rental OR COALESCE(p.vehicle_rental, false)) AS "vehicleRental",
                    (c.accommodation OR COALESCE(p.accommodation,false)) AS accommodation,
                    (c.booking OR COALESCE(p.booking,false)) AS booking
               FROM directory_category c LEFT JOIN directory_category p ON p.id = c.parent_id
              ORDER BY c.parent_id NULLS FIRST, c.name, c.id`,
          )
        ).rows as DirectoryCategory[],
      })),
    async listPublic(
      input: unknown = {},
      featuredOnly: PromotionFilter = false,
      blockViewer?: string | null,
      anyCategory?: ListOptions["anyCategory"],
    ) {
      object(input, [
        "page",
        "pageSize",
        "categoryId",
        "subcategoryId",
        "q",
        "city",
        "latitude",
        "longitude",
        "radiusKm",
        "openNow",
        "sisterLed",
        "womenOnlyService",
      ]);
      return queryPublic(input, featuredOnly, blockViewer, anyCategory ? { anyCategory } : {});
    },
    homeAllPromotions(page = 1, blockViewer?: string | null) {
      return queryPublic({ page }, true, blockViewer, { maximumPageSize: 6 });
    },
    async homeNewest(blockViewer?: string | null) {
      const result = await queryPublic({}, false, blockViewer, {
        maximumPageSize: 6,
        newestFirst: true,
      });
      return result.items;
    },
    /**
     * Published businesses with coordinates, for the map: what a pin and its card show (name,
     * place, category, verification, opening hours, rating and media), all of it public.
     */
    mapPins(): Promise<MapPinRow[]> {
      return safeRead(async () => {
        const result = await database.query(
          `SELECT b.id, b.title, b.city, b.country_code AS "countryCode", b.latitude, b.longitude,
                  b.is_verified AS verified, ${activePromotionSql("b", "nearby")} AS sponsored,
                  c.name AS "categoryName", s.name AS "subcategoryName",
                  (SELECT jsonb_build_object('timezone', d.timezone, 'hours', d.hours, 'amenities', d.amenities, 'breaks', d.breaks, 'closures', d.closures) FROM directory_business_details d WHERE d.business_id = b.id) AS details,
                  ${businessMediaProjection} AS media, ${businessReviewsProjection("b")}
             FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
             LEFT JOIN directory_category c ON c.id = b.category_id
             LEFT JOIN directory_category s ON s.id = b.subcategory_id
            WHERE ${publicBusinessWhere} AND b.latitude IS NOT NULL AND b.longitude IS NOT NULL
            ORDER BY b.published_at DESC NULLS LAST, b.id
            LIMIT 2000`,
        );
        return result.rows as MapPinRow[];
      });
    },
    async readPublic(id: string): Promise<PublicDirectoryBusiness> {
      const key = uuid(id);
      return safeRead(async () => {
        const result = await database.query(
          `SELECT ${publicColumns} FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id WHERE b.id = $1 AND ${publicBusinessWhere}`,
          [key],
        );
        if (!result.rows[0]) fail(404, "BUSINESS_NOT_FOUND");
        const business = dto(result.rows[0] as Row);
        return { ...publicDto(business), contactEmail: business.contactEmail };
      });
    },
  };
}

export type PublicDirectoryService = ReturnType<typeof createPublicDirectoryService>;

/** The shared database facade remains lazy and does not open a connection here. */
export function getPublicDirectoryService(
  database: Database = shareReads(getDatabase()),
): PublicDirectoryService | null {
  // Opening hours count in minutes, so everyone who asks in the same minute shares the answer.
  const now = () => new Date(Math.floor(Date.now() / 60_000) * 60_000);
  return database.configured() ? createPublicDirectoryService({ database, now }) : null;
}
