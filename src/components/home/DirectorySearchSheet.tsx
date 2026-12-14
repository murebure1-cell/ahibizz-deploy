import type { ReactNode } from "react";
import { mapCities, mapPins } from "../../lib/business-map";
import { homeCategories } from "../../lib/home";
import { getDatabase } from "../../server/db";
import { type DirectoryCategory, getPublicDirectoryService } from "../../server/directory";
import { type HomeCounts, homeCounts } from "../../server/directory/home-counts";
import { currentReelViewer } from "../../server/reels/viewer";
import { categoryToneClass } from "./category-tone";
import { SearchSheet, type SearchSheetValue } from "./SearchSheet";

/**
 * The search screen (SearchSheet) with what it offers read on the server: the main categories
 * with their published counts and the places of the published businesses on the map. Istraži
 * and the results use it; a caller that has already read the categories or the counts hands
 * them over so they are not read twice.
 */
export async function DirectorySearchSheet({
  categories,
  counts,
  initial,
  keep,
  triggerClassName,
  triggerLabel,
  children,
}: {
  categories?: Promise<DirectoryCategory[] | null> | readonly DirectoryCategory[] | null;
  counts?: Promise<HomeCounts | null>;
  initial?: Partial<SearchSheetValue>;
  keep?: Record<string, string>;
  triggerClassName?: string;
  triggerLabel?: string;
  children: ReactNode;
}) {
  const service = getPublicDirectoryService();
  const [list, numbers, pins] = await Promise.all([
    categories ??
      service?.categories().then(
        (value) => value.categories,
        () => null,
      ) ??
      null,
    counts ??
      currentReelViewer().then(
        (blockViewer) => homeCounts(getDatabase(), { blockViewer }),
        () => null,
      ),
    service ? service.mapPins().catch(() => []) : [],
  ]);
  return (
    <SearchSheet
      triggerClassName={triggerClassName}
      triggerLabel={triggerLabel}
      initial={initial}
      keep={keep}
      categories={(list ?? [])
        .filter((category) => category.parentId === null)
        .map((category) => ({
          id: category.id,
          label: category.name,
          icon: homeCategories([category])[0]?.icon ?? "shop",
          tone: categoryToneClass(category.name),
          count: numbers ? (numbers.byCategory.get(category.id) ?? 0) : null,
        }))}
      places={mapCities(mapPins(pins)).map(({ name, count }) => ({ name, count }))}
    >
      {children}
    </SearchSheet>
  );
}
