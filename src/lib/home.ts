export type HomeCategory = {
  id: string;
  label: string;
  href: string;
  icon?: "heart" | "home" | "coffee" | "shop" | "bed" | "car" | "knife" | "wrench";
};

/** A category tile on the wide home: the category with its number of published businesses. */
export type HomeCategoryTile = HomeCategory & { count: number };

/** How many category tiles the wide home shows before "Sve kategorije". */
export const homeCategoryTileLimit = 7;

/** A missing, duplicated or control-character location never becomes an active place. */
export function homePlace(value: unknown): string {
  if (
    typeof value !== "string" ||
    [...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
  )
    return "";
  return value.trim().slice(0, 100);
}

type CategorySource = {
  id: string;
  name: string;
  parentId: string | null;
  accommodation?: boolean;
};

export function homeCategories(categories: readonly CategorySource[], place = ""): HomeCategory[] {
  return categories
    .filter((category) => category.parentId === null)
    .map((category) => ({
      id: category.id,
      label: category.name,
      href: `/pretraga?${new URLSearchParams({
        categoryId: category.id,
        ...(place ? { mjesto: place } : {}),
      })}`,
      icon: category.accommodation ? "bed" : categoryIcon(category.name),
    }));
}

/**
 * The wide home's tiles: the main categories that have published businesses (in the chosen
 * place, when there is one), the fullest first, then by name; at most seven.
 */
export function homeCategoryTiles(
  categories: readonly CategorySource[],
  counts: ReadonlyMap<string, number> | null | undefined,
  place = "",
): HomeCategoryTile[] {
  if (!counts) return [];
  return homeCategories(categories, place)
    .map((category) => ({ ...category, count: counts.get(category.id) ?? 0 }))
    .filter((category) => Number.isInteger(category.count) && category.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "bs"))
    .slice(0, homeCategoryTileLimit);
}

/** The icon a category gets wherever it is shown: home tiles and the listing card. */
export function categoryIcon(name: string): NonNullable<HomeCategory["icon"]> {
  const label = name.toLocaleLowerCase("bs");
  if (/zdrav|ljepot/.test(label)) return "heart";
  if (/\bdom\b|namje[šs]taj|ure[đd]enje/.test(label)) return "home";
  if (/ugostitelj|restoran|kafi[ćc]|prehran|hran[ae]/.test(label)) return "coffee";
  if (/smje[šs]taj|apartman|hotel|no[ćc]enj/.test(label)) return "bed";
  if (/vozil|rent|automobil|\bauto|moto|servis.*auto/.test(label)) return "car";
  if (/mesn|mesar/.test(label)) return "knife";
  if (/servis|majstor|popravk/.test(label)) return "wrench";
  return "shop";
}
