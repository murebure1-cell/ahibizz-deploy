/** A category as the business screens hold it: enough to find a main category's slug. */
type Category = { id: string; slug?: string; parentId: string | null };

/**
 * The main categories whose businesses serve food or sell meat: only they get "Jelovnik i meso"
 * (the menu and the origin of the meat). A phone repair shop has none.
 */
export const menuCategorySlugs: readonly string[] = [
  "ugostiteljski-objekti",
  "mesnice",
  "namirnice",
];

/** Whether a business in this category (or subcategory) keeps a menu. */
export function hasMenuCategory(
  categories: readonly Category[],
  root: string,
  sub?: string | null,
): boolean {
  const main = (id: string | null | undefined) => {
    const category = id ? categories.find((c) => c.id === id) : undefined;
    return category?.parentId ? categories.find((c) => c.id === category.parentId) : category;
  };
  return [main(root), main(sub)].some(
    (category) => category?.slug !== undefined && menuCategorySlugs.includes(category.slug),
  );
}
