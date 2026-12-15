import { type GlobeView, globeVector, type Vector } from "./dot-globe";

/**
 * The globe of "Zašto AhiBizz" (owner, 2026-12-03: "Neka i ovdje bude globus koji spaja sve
 * države … ali da je globus"): Bosnia and Herzegovina joined to the cities of the diaspora in
 * why-map.ts by great-circle arcs that rise over the ball, higher the farther they reach. It
 * rocks slowly between Europe and the Atlantic so home never turns away, and a light runs from
 * home along each arc in turn. Only geometry and timing live here, so they can be tested without
 * a browser; components/landing/WhyGlobe.tsx paints them on the dotted ball of lib/dot-globe.ts.
 */

const degree = Math.PI / 180;

export type GlobePlace = { name: string; latitude: number; longitude: number };

/** Seen from a little above, so 44°N sits comfortably over the middle; the axis leans a little. */
export const whyGlobeTilt = { elevation: 32 * degree, roll: 10 * degree } as const;

/**
 * The two views it rocks between, as the longitude that faces the viewer: Europe with Istanbul
 * (home near the middle) and the Atlantic, where Toronto and Chicago come round.
 */
export const whyGlobeRock = { east: 16, west: -30 } as const;

/** The ball's radius as a share of half the square; the rest is room for raised arcs and names. */
export const whyGlobeBall = 0.86;

/**
 * The highest an arc rises over the ball, in radii of the ball. With the ball's share of the
 * square it keeps every arc inside the canvas however the globe is turned: (1 + highestArc) ×
 * whyGlobeBall stays under 0.98.
 */
export const highestArc = 0.13;

/** Under this width of the square, in pixels, the names are set smaller, so all of them fit. */
export const whyGlobeSmall = 480;

/**
 * Fallbacks for the motion tokens in src/app/motion.css, used before the stylesheet answers: one
 * rock, the light's trip on the longest arc, the glide back after a drag, the rest before it,
 * the ring round home, how fast a fling dies away and how fast a name fades in or out.
 */
export const whyGlobeTimes = {
  rock: 40000,
  light: 2400,
  back: 1200,
  rest: 2400,
  pulse: 2200,
  fling: 320,
  name: 160,
} as const;

/** How high an arc rises at its middle, in radii: more the farther it reaches, never past highestArc. */
export function arcLift(angle: number): number {
  return highestArc * Math.tanh((0.36 * Math.max(0, angle)) / highestArc);
}

export type GlobeArc = {
  name: string;
  from: Vector;
  to: Vector;
  /** The angle between its two ends at the ball's centre, in radians. */
  angle: number;
  /** How high it rises at its middle (arcLift of its angle). */
  lift: number;
};

export type GlobeScene = {
  home: GlobePlace & { vector: Vector };
  cities: (GlobePlace & { vector: Vector })[];
  /** One arc from home to each city, in the cities' order. */
  arcs: GlobeArc[];
};

/** Home, the cities and an arc from home to each of them, on the unit ball. */
export function whyGlobeScene(home: GlobePlace, cities: readonly GlobePlace[]): GlobeScene {
  const from = globeVector(home.latitude, home.longitude);
  const placed = cities.map((city) => ({
    ...city,
    vector: globeVector(city.latitude, city.longitude),
  }));
  return {
    home: { ...home, vector: from },
    cities: placed,
    arcs: placed.map(({ name, vector: to }) => {
      const cosine = from[0] * to[0] + from[1] * to[1] + from[2] * to[2];
      const angle = Math.acos(Math.min(1, Math.max(-1, cosine)));
      return { name, from, to, angle, lift: arcLift(angle) };
    }),
  };
}

/**
 * The point at `t` of an arc (0 at home, 1 at the city): along the great circle between its ends,
 * raised over the ball by its lift at the middle and not at all at the ends.
 */
export function arcPoint(arc: GlobeArc, t: number): Vector {
  const { from, to, angle, lift } = arc;
  const sine = Math.sin(angle);
  let a = 1 - t;
  let b = t;
  if (sine > 1e-9) {
    a = Math.sin((1 - t) * angle) / sine;
    b = Math.sin(t * angle) / sine;
  }
  const x = a * from[0] + b * to[0];
  const y = a * from[1] + b * to[1];
  const z = a * from[2] + b * to[2];
  const height = (1 + lift * Math.sin(Math.PI * t)) / (Math.hypot(x, y, z) || 1);
  return [x * height, y * height, z * height];
}

/** A point in a view (globeTurn's table): x to the right and y up, in radii, z towards the viewer. */
export function viewPoint(table: ArrayLike<number>, [x, y, z]: Vector): Vector {
  return [
    (table[0] ?? 0) * x + (table[1] ?? 0) * y + (table[2] ?? 0) * z,
    (table[3] ?? 0) * x + (table[4] ?? 0) * y + (table[5] ?? 0) * z,
    (table[6] ?? 0) * x + (table[7] ?? 0) * y + (table[8] ?? 0) * z,
  ];
}

/**
 * Whether a point on or over the ball can be seen in a view: it is hidden only while the ball
 * stands between it and the viewer, that is behind the ball's middle (z below zero) and inside
 * its outline. A point on the surface is therefore seen only on the near half, while a raised arc
 * still shows where it rises beyond the rim.
 */
export function canSee([x, y, z]: Vector): boolean {
  return z > 0 || x * x + y * y >= 1;
}

/**
 * The parts of an arc between `from` and `to` (0 at home, 1 at the city) that can be seen in a
 * view, each as [x, y, x, y, …] in radii. A part ends exactly where the arc goes behind the ball.
 */
export function visibleRuns(arc: GlobeArc, table: ArrayLike<number>, from = 0, to = 1): number[][] {
  const runs: number[][] = [];
  if (!(to > from)) return runs;
  const steps = Math.max(2, Math.ceil(((to - from) * arc.angle) / (1.5 * degree)));
  const at = (t: number) => viewPoint(table, arcPoint(arc, t));
  const start = at(from);
  let run: number[] | null = canSee(start) ? [start[0], start[1]] : null;
  let lastT = from;
  for (let step = 1; step <= steps; step++) {
    const t = from + ((to - from) * step) / steps;
    const point = at(t);
    const seen = canSee(point);
    if (seen !== (run !== null)) {
      // The rim lies between the last point and this one: halve the gap until it is found.
      let low = lastT;
      let high = t;
      for (let k = 0; k < 16; k++) {
        const middle = (low + high) / 2;
        if (canSee(at(middle)) === seen) high = middle;
        else low = middle;
      }
      const edge = at(seen ? high : low);
      if (seen) run = [edge[0], edge[1]];
      else if (run) {
        run.push(edge[0], edge[1]);
        runs.push(run);
        run = null;
      }
    }
    if (seen && run) run.push(point[0], point[1]);
    lastT = t;
  }
  if (run && run.length >= 4) runs.push(run);
  return runs;
}

/** The longitude facing the viewer at `phase` of a rock: 0 Europe, ½ the Atlantic, 1 Europe again. */
export function rockLongitude(phase: number): number {
  const { east, west } = whyGlobeRock;
  return (east + west) / 2 + ((east - west) / 2) * Math.cos(2 * Math.PI * phase);
}

/** The view while it rocks; `offset` is the turn a drag added, in radians. */
export function rockView(phase: number, offset = 0): GlobeView {
  return { spin: -rockLongitude(phase) * degree + offset, ...whyGlobeTilt };
}

/**
 * The one still view under reduced motion: it faces the middle between the westernmost and the
 * easternmost place, so home and every city are in sight at once.
 */
export function stillView(scene: Pick<GlobeScene, "home" | "cities">, offset = 0): GlobeView {
  const base = scene.home.longitude;
  let west = 0;
  let east = 0;
  for (const city of scene.cities) {
    const delta = ((((city.longitude - base) % 360) + 540) % 360) - 180;
    west = Math.min(west, delta);
    east = Math.max(east, delta);
  }
  return { spin: -(base + (west + east) / 2) * degree + offset, ...whyGlobeTilt };
}

/** A turn written between -π and π: the same view, the short way back to it. */
export function shortTurn(angle: number): number {
  const full = Math.PI * 2;
  return ((((angle + Math.PI) % full) + full) % full) - Math.PI;
}

export type LightSchedule = {
  trips: { start: number; length: number }[];
  /** How long a city's ring answers after the light arrives, before the next trip. */
  pause: number;
  cycle: number;
};

/**
 * When the light runs along each arc, one after another: the longest arc takes `longest`
 * milliseconds and the shortest about half of that; after each trip the city answers with a
 * ring for a third of `longest` before the next trip starts.
 */
export function lightSchedule(
  arcs: readonly Pick<GlobeArc, "angle">[],
  longest: number,
): LightSchedule {
  const widest = Math.max(1e-9, ...arcs.map((arc) => arc.angle));
  const pause = longest / 3;
  let at = 0;
  const trips = arcs.map((arc) => {
    const trip = { start: at, length: longest * (0.5 + 0.5 * (arc.angle / widest)) };
    at += trip.length + pause;
    return trip;
  });
  return { trips, pause, cycle: at };
}

export type LightMoment = { index: number; stage: "run" | "arrive"; progress: number };

/** Where the light is at `clock` milliseconds: running along an arc, or its city answering. */
export function lightAt(clock: number, schedule: LightSchedule): LightMoment | null {
  const { trips, pause, cycle } = schedule;
  if (!(cycle > 0) || !Number.isFinite(clock)) return null;
  const at = ((clock % cycle) + cycle) % cycle;
  for (const [index, trip] of trips.entries()) {
    const end = trip.start + trip.length;
    if (at < trip.start) break;
    if (at < end) return { index, stage: "run", progress: (at - trip.start) / trip.length };
    if (at < end + pause) return { index, stage: "arrive", progress: (at - end) / pause };
  }
  return null;
}

export type GlobeMoment = { view: GlobeView; light: LightMoment | null };

/**
 * What the globe shows at a moment. Under reduced motion (`still`) it is the one still view, a
 * drag's turn apart, with no light; otherwise the rock at `phase` (in rocks) and the light at
 * `clock` (in milliseconds).
 */
export function globeMoment(
  scene: GlobeScene,
  schedule: LightSchedule,
  state: { still: boolean; phase: number; clock: number; offset: number },
): GlobeMoment {
  if (state.still) return { view: stillView(scene, state.offset), light: null };
  return { view: rockView(state.phase, state.offset), light: lightAt(state.clock, schedule) };
}

export type LabelSpot =
  | "right"
  | "left"
  | "above"
  | "below"
  | "upperRight"
  | "upperLeft"
  | "lowerRight"
  | "lowerLeft";

export type Box = { left: number; top: number; right: number; bottom: number };

export type LabelAsk = {
  /** The dot the name belongs to, on the screen in pixels (y down). */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Space between the dot's centre and the nearest edge of the name. */
  gap: number;
  /** Where the name may stand, best first. */
  spots: readonly LabelSpot[];
  /** Where it stood in the last frame; kept while it still fits, so names do not jump. */
  previous?: LabelSpot | null;
};

/** Home's name stands under it first, as on the flat map. */
export const homeSpots: readonly LabelSpot[] = [
  "below",
  "lowerRight",
  "lowerLeft",
  "above",
  "right",
  "left",
  "upperRight",
  "upperLeft",
];

const spotDirections: Record<LabelSpot, readonly [number, number]> = {
  right: [1, 0],
  left: [-1, 0],
  above: [0, -1],
  below: [0, 1],
  upperRight: [Math.SQRT1_2, -Math.SQRT1_2],
  upperLeft: [-Math.SQRT1_2, -Math.SQRT1_2],
  lowerRight: [Math.SQRT1_2, Math.SQRT1_2],
  lowerLeft: [-Math.SQRT1_2, Math.SQRT1_2],
};

/**
 * A city's spots, best first: away from home on the screen (`dx`, `dy`, y down), so the names
 * spread out from the middle; beside the dot reads better than over it, so sides win a tie.
 */
export function spotsAwayFrom(dx: number, dy: number): LabelSpot[] {
  const length = Math.hypot(dx, dy) || 1;
  const score = (spot: LabelSpot) => {
    const [sx, sy] = spotDirections[spot];
    return (sx * dx + sy * dy) / length + (sy === 0 ? 0.2 : 0);
  };
  return (Object.keys(spotDirections) as LabelSpot[]).sort((a, b) => score(b) - score(a));
}

export function labelBox(
  spot: LabelSpot,
  ask: Pick<LabelAsk, "x" | "y" | "width" | "height" | "gap">,
): Box {
  const { x, y, width, height, gap } = ask;
  const slant = gap * 0.75;
  const at = (left: number, top: number): Box => ({
    left,
    top,
    right: left + width,
    bottom: top + height,
  });
  switch (spot) {
    case "right":
      return at(x + gap, y - height / 2);
    case "left":
      return at(x - gap - width, y - height / 2);
    case "above":
      return at(x - width / 2, y - gap - height);
    case "below":
      return at(x - width / 2, y + gap);
    case "upperRight":
      return at(x + slant, y - slant - height);
    case "upperLeft":
      return at(x - slant - width, y - slant - height);
    case "lowerRight":
      return at(x + slant, y + slant);
    case "lowerLeft":
      return at(x - slant - width, y + slant);
  }
}

export function boxesMeet(a: Box, b: Box, pad = 0): boolean {
  return (
    a.left < b.right + pad &&
    b.left < a.right + pad &&
    a.top < b.bottom + pad &&
    b.top < a.bottom + pad
  );
}

export type NameAsk = LabelAsk & {
  key: number;
  /** How far the dot is from home on the screen; home's own name has none and goes first. */
  distance: number;
};

/**
 * Home's name first, then the cities' names nearest home first, as their room is the tightest;
 * if that leaves a name out, the farthest first is tried as well and whichever places more names
 * is kept. Returns each name's spot by its key (null for a name left out).
 */
export function placeNames(
  asks: readonly NameAsk[],
  bounds: Box,
  obstacles: readonly Box[],
): Map<number, LabelSpot | null> {
  const near = [...asks].sort((a, b) => a.distance - b.distance);
  let order = near;
  let spots = placeLabels(order, bounds, obstacles);
  if (spots.includes(null)) {
    const far = [...asks].sort((a, b) => {
      if (a.distance <= 0) return -1;
      if (b.distance <= 0) return 1;
      return b.distance - a.distance;
    });
    const other = placeLabels(far, bounds, obstacles);
    const count = (list: (LabelSpot | null)[]) => list.filter(Boolean).length;
    if (count(other) > count(spots)) {
      order = far;
      spots = other;
    }
  }
  return new Map(order.map((ask, index) => [ask.key, spots[index] ?? null]));
}

/** Below this much a name is not drawn at all: one that fades out is gone once it falls under it. */
export const nameGone = 0.04;

/** A name on the globe from frame to frame: where it stands and how much of it shows. */
export type ShownName = { spot: LabelSpot | null; alpha: number };

export type NameStep = {
  /** Its spot in this frame (placeNames), or null when it has none. */
  spot: LabelSpot | null;
  /** How much of it should show at that spot; less towards the rim. */
  target: number;
  ask: Pick<LabelAsk, "x" | "y" | "width" | "height" | "gap">;
};

/**
 * Moves the names one frame on and returns where each one shows (null where it does not). Each
 * eases towards its target by `settle` (1 jumps, as on the first frame and under reduced motion);
 * one that loses its spot fades out where it stood, and one that has to stand elsewhere starts
 * again from nothing at its new spot. A name that would show over one still fading out waits
 * until that one is gone, so two names never show over one another, not even while one gives
 * way to the other.
 */
export function stepNames(
  shown: ShownName[],
  steps: readonly NameStep[],
  settle: number,
): (Box | null)[] {
  const boxes = steps.map((step, index) => {
    const name = shown[index];
    if (!name) return null;
    if (step.spot && step.spot !== name.spot) {
      if (name.spot && settle < 1) name.alpha = 0;
      name.spot = step.spot;
    }
    return name.spot ? labelBox(name.spot, step.ask) : null;
  });
  const leaving = boxes.map((box, index) =>
    settle < 1 && !steps[index]?.spot && (shown[index]?.alpha ?? 0) >= nameGone ? box : null,
  );
  return steps.map((step, index) => {
    const name = shown[index];
    const box = boxes[index];
    if (!name || !box) return null;
    let target = step.spot ? step.target : 0;
    if (
      target > name.alpha &&
      leaving.some((other, key) => key !== index && other !== null && boxesMeet(box, other))
    )
      target = name.alpha;
    name.alpha += (target - name.alpha) * settle;
    if (name.alpha >= nameGone) return box;
    // A name that has faded away may stand somewhere else when it comes back.
    if (!step.spot) name.spot = null;
    return null;
  });
}

/**
 * Names placed one by one in the given order: each takes the first spot that stays inside
 * `bounds` and clear of the names already placed (by `pad`) and of `obstacles` (the dots). A
 * name with no free spot is left out (null) and fades away.
 */
export function placeLabels(
  asks: readonly LabelAsk[],
  bounds: Box,
  obstacles: readonly Box[],
  pad = 3,
): (LabelSpot | null)[] {
  const placed: Box[] = [];
  return asks.map((ask) => {
    const order = ask.previous
      ? [ask.previous, ...ask.spots.filter((spot) => spot !== ask.previous)]
      : ask.spots;
    for (const spot of order) {
      const box = labelBox(spot, ask);
      if (
        box.left < bounds.left ||
        box.top < bounds.top ||
        box.right > bounds.right ||
        box.bottom > bounds.bottom
      )
        continue;
      if (placed.some((other) => boxesMeet(box, other, pad))) continue;
      if (obstacles.some((other) => boxesMeet(box, other))) continue;
      placed.push(box);
      return spot;
    }
    return null;
  });
}
