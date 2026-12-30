import { type SearchRow, searchRows } from "../../lib/directory-navigation";
import { type Database, getDatabase } from "../db";
import { activePromotionSql, viewerCountrySql } from "../promotions/read";
import { shareReads } from "../shared-read";
import { publicBusinessWhere } from "./public-rule";
import {
  type DirectoryReadDatabase,
  dto,
  inCity,
  publicColumns,
  publicDto,
  type Row,
  safeRead,
} from "./read-service";
import type { DirectoryCategory, PublicDirectoryBusiness } from "./types";

/** The home rows under the categories (canvas Početna, owner's order of 2026-12-01). */
export const homeRowKeys = [
  "restaurants",
  "autoServices",
  "health",
  "women",
  "butchers",
  "forHome",
] as const;
export type HomeRowKey = (typeof homeRowKeys)[number];

/** How many cards a row shows; "Pogledaj sve" opens the full search. */
export const homeRowLimit = 7;

/**
 * Rows are keyed by category slug, never by name. Categories are owner-made rows; a slug that
 * is missing on a database simply leaves its row out. Migration 0076 moved Automehaničar and
 * Autoelektričar under Auto-moto servisi with their slugs; the row still names them, so it reads
 * the same on a database that has not moved them, and "?red=autoservisi" keeps its meaning.
 * Since 0076 Auto-moto servisi also holds car washes, rentals, dealers and driving schools, so
 * the row reads only its repair subcategories, and the category itself only for a business
 * that has no subcategory yet (all of them before 0076).
 */
const rowSlugs: Record<
  Exclude<HomeRowKey, "women">,
  {
    categories: readonly string[];
    subcategories: readonly string[];
    bareCategories?: readonly string[];
  }
> = {
  restaurants: { categories: [], subcategories: ["ugostiteljski-objekti-restoran"] },
  autoServices: {
    categories: [],
    bareCategories: ["auto-moto-servisi"],
    subcategories: [
      "servisi-automehanicar",
      "servisi-autoelektricar",
      "auto-moto-servisi-vulkanizer",
      "auto-moto-servisi-autolimar",
      "auto-moto-servisi-autolakirer",
      "auto-moto-servisi-auto-stakla",
      "auto-moto-servisi-auto-klima",
      "auto-moto-servisi-auto-plin",
      "auto-moto-servisi-auto-presvlake",
      "auto-moto-servisi-moto-servis",
      "auto-moto-servisi-servis-kamiona",
    ],
  },
  // Renamed to "Zdravlje i ljepota" in 0074 and "Ljepota i njega" in 0076; the slug stayed.
  health: { categories: ["ljepota-i-zdravlje"], subcategories: [] },
  butchers: { categories: ["mesnice"], subcategories: [] },
  forHome: { categories: ["sve-za-dom"], subcategories: [] },
};

export type HomeRowSpec = {
  /** A fixed row's key, or "kategorija:<id>" for a row of a main category (see homeMoreSpecs). */
  key: string;
  /** Only on a category's own row: the category's name. */
  title?: string;
  categoryIds: string[];
  subcategoryIds: string[];
  /** Main categories that count only for a business without a subcategory. */
  bareCategoryIds: string[];
  /** "Za žene": businesses whose owner stated "Usluga samo za žene". */
  womenOnly: boolean;
  /** Where "Pogledaj sve" leads: the search with the same filter and the chosen place. */
  href: string;
};

type CategoryLink = Pick<DirectoryCategory, "id" | "slug" | "parentId"> & { name?: string };

export function homeRowSpecs(categories: readonly CategoryLink[], place = ""): HomeRowSpec[] {
  const bySlug = new Map(categories.map((category) => [category.slug, category]));
  const search = (filter: Record<string, string>) =>
    `/pretraga?${new URLSearchParams({ ...filter, ...(place ? { mjesto: place } : {}) })}`;
  const specs: HomeRowSpec[] = [];
  for (const key of homeRowKeys) {
    if (key === "women") {
      specs.push({
        key,
        categoryIds: [],
        subcategoryIds: [],
        bareCategoryIds: [],
        womenOnly: true,
        href: search({ zene: "1" }),
      });
      continue;
    }
    const slugs = rowSlugs[key];
    const mainOf = (list: readonly string[] = []) =>
      list
        .map((slug) => bySlug.get(slug))
        .filter((category) => category && category.parentId === null) as CategoryLink[];
    const main = mainOf(slugs.categories);
    const bare = mainOf(slugs.bareCategories);
    const sub = slugs.subcategories
      .map((slug) => bySlug.get(slug))
      .filter((category) => category && category.parentId !== null) as CategoryLink[];
    const first = main[0];
    const firstSub = sub[0];
    // A row with more than one source opens the search with all of them ("?red=").
    const alias = (Object.keys(searchRows) as SearchRow[]).find((row) => searchRows[row] === key);
    let href: string;
    if (alias && main.length + sub.length + bare.length > 1) href = search({ red: alias });
    else if (first) href = search({ categoryId: first.id });
    else if (firstSub?.parentId)
      href = search({ categoryId: firstSub.parentId, subcategoryId: firstSub.id });
    else if (bare[0] && alias) href = search({ red: alias });
    else continue;
    specs.push({
      key,
      categoryIds: main.map(({ id }) => id),
      subcategoryIds: sub.map(({ id }) => id),
      bareCategoryIds: bare.map(({ id }) => id),
      womenOnly: false,
      href,
    });
  }
  return specs;
}

/**
 * One more row for every main category the fixed rows do not show whole (owner, 2026-12-06):
 * a row appears by itself once a business is published in it, since an empty row is not drawn.
 * Where a fixed row already shows part of a category (Restorani, Autoservisi), the rest goes
 * row by kind: one row per remaining subcategory under its own name ("Pekara", "Fast Food"),
 * and the category's own row only for businesses without a subcategory. No business stands in
 * two rows.
 */
export function homeMoreSpecs(
  categories: readonly CategoryLink[],
  fixed: readonly HomeRowSpec[],
  place = "",
): HomeRowSpec[] {
  const whole = new Set(fixed.flatMap((spec) => spec.categoryIds));
  const shownSubs = new Set(fixed.flatMap((spec) => spec.subcategoryIds));
  const shownBare = new Set(fixed.flatMap((spec) => spec.bareCategoryIds));
  const specs: HomeRowSpec[] = [];
  for (const category of categories) {
    if (category.parentId !== null || whole.has(category.id)) continue;
    const children = categories.filter((item) => item.parentId === category.id);
    const partly = shownBare.has(category.id) || children.some(({ id }) => shownSubs.has(id));
    const search = (filter: Record<string, string>) =>
      `/pretraga?${new URLSearchParams({ categoryId: category.id, ...filter, ...(place ? { mjesto: place } : {}) })}`;
    if (partly)
      for (const kind of children.filter(({ id }) => !shownSubs.has(id)))
        specs.push({
          key: `vrsta:${kind.id}`,
          title: kind.name ?? kind.slug,
          categoryIds: [],
          subcategoryIds: [kind.id],
          bareCategoryIds: [],
          womenOnly: false,
          href: search({ subcategoryId: kind.id }),
        });
    if (partly && shownBare.has(category.id)) continue;
    specs.push({
      key: `kategorija:${category.id}`,
      title: category.name ?? category.slug,
      categoryIds: partly ? [] : [category.id],
      subcategoryIds: [],
      bareCategoryIds: partly ? [category.id] : [],
      womenOnly: false,
      href: search({}),
    });
  }
  return specs;
}

/**
 * Whether a business takes appointments now, by the same rule as the public booking: booking
 * is on, it has hours, and at least one of its chosen services is active.
 */
export const bookableColumn = `EXISTS (SELECT 1 FROM booking_settings s
     WHERE s.business_id = b.id AND s.enabled AND jsonb_array_length(s.windows) > 0
       AND EXISTS (SELECT 1 FROM booking_service bs
                    WHERE bs.business_id = b.id AND bs.id = ANY(s.service_ids) AND bs.active)) AS bookable`;

/**
 * Every home row in one round trip: one LATERAL subquery per row, each newest first and at
 * most `homeRowLimit` cards, with the same public conditions and block rule as the search.
 */
export async function readHomeRows(
  database: DirectoryReadDatabase,
  specs: readonly HomeRowSpec[],
  { place = "", blockViewer = null }: { place?: string; blockViewer?: string | null } = {},
): Promise<Map<string, PublicDirectoryBusiness[]>> {
  const rows = new Map<string, PublicDirectoryBusiness[]>();
  if (!specs.length) return rows;
  const values: unknown[] = [];
  const keys = specs.map((spec, index) => {
    const key = values.push(spec.key);
    const main = values.push(spec.categoryIds);
    const sub = values.push(spec.subcategoryIds);
    const bare = values.push(spec.bareCategoryIds);
    const women = values.push(spec.womenOnly);
    return `(${index}, $${key}::text, $${main}::uuid[], $${sub}::uuid[], $${bare}::uuid[], $${women}::boolean)`;
  });
  const filters = [
    publicBusinessWhere,
    "(b.category_id = ANY(k.category_ids) OR b.subcategory_id = ANY(k.subcategory_ids) OR b.extra_subcategory_ids && k.subcategory_ids OR (b.subcategory_id IS NULL AND b.category_id = ANY(k.bare_category_ids)) OR (k.women_only AND b.women_only_service))",
  ];
  if (place) filters.push(inCity("b.city", place, values));
  const viewer = blockViewer ? `$${values.push(blockViewer)}` : null;
  if (viewer)
    filters.push(
      `NOT EXISTS (SELECT 1 FROM people_block pb WHERE pb.actor_id=${viewer} AND pb.target_id=b.owner_user_id AND pb.blocked)`,
    );
  const limit = values.push(homeRowLimit);
  // A paid place goes first in its row, as in the search: "Prvi u kategoriji" and "Prvi u
  // pretrazi" as far as each reaches, "Prvi u blizini" where a place is chosen.
  const sponsored = [
    activePromotionSql("b", "category", place ? undefined : viewerCountrySql(viewer)),
    activePromotionSql("b", "home"),
    ...(place ? [activePromotionSql("b", "nearby")] : []),
  ].join(" OR ");
  return safeRead(async () => {
    const result = await database.query(
      `SELECT k.row_key AS "rowKey", x.*
         FROM (VALUES ${keys.join(", ")}) AS k(ord, row_key, category_ids, subcategory_ids, bare_category_ids, women_only)
        CROSS JOIN LATERAL (
          SELECT ${publicColumns}, ${bookableColumn}, (${sponsored}) AS sponsored
            FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
           WHERE ${filters.join(" AND ")}
           ORDER BY (${sponsored}) DESC, b.published_at DESC NULLS LAST, b.id DESC
           LIMIT $${limit}
        ) x
        ORDER BY k.ord, x.sponsored DESC, x."publishedAt" DESC NULLS LAST, x.id DESC`,
      values,
    );
    for (const { rowKey, bookable, ...row } of result.rows as (Row & {
      rowKey: string;
      bookable?: boolean;
    })[]) {
      const list = rows.get(rowKey) ?? [];
      list.push({ ...publicDto(dto(row)), ...(bookable === true ? { bookable: true } : {}) });
      rows.set(rowKey, list);
    }
    return rows;
  });
}

/** The home's rows from the shared database, or null when it is not configured or fails. */
export async function homeRows(
  categories: readonly CategoryLink[],
  options: { place?: string; blockViewer?: string | null } = {},
  database: Database = shareReads(getDatabase()),
): Promise<{ specs: HomeRowSpec[]; rows: Map<string, PublicDirectoryBusiness[]> } | null> {
  if (!database.configured()) return null;
  const fixed = homeRowSpecs(categories, options.place);
  const specs = [...fixed, ...homeMoreSpecs(categories, fixed, options.place)];
  try {
    return { specs, rows: await readHomeRows(database, specs, options) };
  } catch {
    return null;
  }
}
