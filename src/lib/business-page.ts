/**
 * The grid of all photos on a business page goes one wide photo, then two side by side; a photo
 * that would stand alone in a row of two is wide too, so the grid never ends on an empty place.
 */
export function photoIsWide(position: number, total: number): boolean {
  return position % 3 === 0 || (position === total - 1 && position % 3 === 1);
}
