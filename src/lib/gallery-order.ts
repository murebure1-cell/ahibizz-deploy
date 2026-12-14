/**
 * The order of a business's gallery (owner, 2026-12-12). A photo is named by its place (slot 1 to
 * 8), which never changes: rooms, cars and the photo's address refer to it. The order is a list of
 * places. A place the list does not name follows the named ones by its number, so an empty list
 * reads the gallery as it was before its owner could move photos.
 */
export const galleryPlaces = 8;

function place(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= galleryPlaces;
}

/** A list of places without repeats, or null when the value is anything else. */
export function readGalleryOrder(value: unknown): number[] | null {
  if (
    !Array.isArray(value) ||
    value.length > galleryPlaces ||
    !value.every(place) ||
    new Set(value).size !== value.length
  )
    return null;
  return [...value];
}

/** The given places as the order shows them: the named ones first, the rest by their number. */
export function galleryInOrder(order: readonly number[], places: Iterable<number>): number[] {
  const rank = (slot: number) => {
    const index = order.indexOf(slot);
    return index < 0 ? galleryPlaces : index;
  };
  return [...new Set(places)].sort((a, b) => rank(a) - rank(b) || a - b);
}

/** Whether a list names exactly the given places, each once. */
export function namesGallery(order: readonly number[], places: readonly number[]): boolean {
  return (
    order.length === places.length &&
    new Set(order).size === order.length &&
    order.every((slot) => places.includes(slot))
  );
}

/**
 * The order to keep after a photo was added at a place that held none: the photos already there
 * stay as they were shown, and the new one goes to the end.
 */
export function galleryOrderWithNew(
  order: readonly number[],
  others: Iterable<number>,
  added: number,
): number[] {
  return [
    ...galleryInOrder(
      order,
      [...others].filter((slot) => slot !== added),
    ),
    added,
  ];
}

/**
 * The order to keep after the owner arranged the photos they see. An approved photo whose removal
 * still waits for review is not among those: it stays public, after the arranged ones.
 */
export function galleryOrderAfterArranging(
  order: readonly number[],
  arranged: readonly number[],
  live: Iterable<number>,
): number[] {
  return [
    ...arranged,
    ...galleryInOrder(
      order,
      [...live].filter((slot) => !arranged.includes(slot)),
    ),
  ];
}

/** One step towards the start, one step towards the end, or all the way to the start. */
export type GalleryMove = "forward" | "back" | "first";

/** Where a move would put the photo standing at `index` among `total`, or null when it stays. */
export function galleryMoveTarget(index: number, total: number, move: GalleryMove): number | null {
  if (!Number.isInteger(index) || index < 0 || index >= total) return null;
  const target = move === "first" ? 0 : move === "forward" ? index - 1 : index + 1;
  return target < 0 || target >= total || target === index ? null : target;
}

/** The list with one photo put at another position, or null when nothing would change. */
export function placeInGallery(
  order: readonly number[],
  slot: number,
  position: number,
): number[] | null {
  const from = order.indexOf(slot);
  if (
    from < 0 ||
    !Number.isInteger(position) ||
    position < 0 ||
    position >= order.length ||
    position === from
  )
    return null;
  const next = order.filter((other) => other !== slot);
  next.splice(position, 0, slot);
  return next;
}

/** The list after one move of one photo, or null when the photo is already there. */
export function moveInGallery(
  order: readonly number[],
  slot: number,
  move: GalleryMove,
): number[] | null {
  const target = galleryMoveTarget(order.indexOf(slot), order.length, move);
  return target === null ? null : placeInGallery(order, slot, target);
}
