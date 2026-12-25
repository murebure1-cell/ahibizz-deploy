export type LivePlace = { latitude: number; longitude: number; country: string };
export type LiveTotals = {
  members: number;
  businesses: number;
  cities: number;
  countries: number;
  /** Where the lights of the globe stand, the place with most businesses first. */
  places: LivePlace[];
  /** The city of the business published last, for the light when the number grows. */
  newest: { city: string; latitude: number; longitude: number } | null;
};

/** The next round number to reach: 100, 250, 500, 1000, 2500 … */
export function nextGoal(count: number): number {
  for (let unit = 100; ; unit *= 10)
    for (const step of [1, 2.5, 5]) if (unit * step > count) return unit * step;
}
