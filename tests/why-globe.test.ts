import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { whyMap } from "../src/components/landing/why-map";
import { type GlobeView, globeTurn, globeVector, type Vector } from "../src/lib/dot-globe";
import { parseDurationMs } from "../src/lib/motion-tokens";
import {
  arcLift,
  arcPoint,
  type Box,
  boxesMeet,
  canSee,
  globeMoment,
  highestArc,
  homeSpots,
  labelBox,
  lightAt,
  lightSchedule,
  type NameAsk,
  nameGone,
  placeLabels,
  placeNames,
  rockLongitude,
  rockView,
  type ShownName,
  shortTurn,
  spotsAwayFrom,
  stepNames,
  stillView,
  viewPoint,
  visibleRuns,
  whyGlobeBall,
  whyGlobeRock,
  whyGlobeScene,
  whyGlobeSmall,
  whyGlobeTilt,
  whyGlobeTimes,
} from "../src/lib/why-globe";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const close = (a: number, b: number, tolerance = 1e-9) => Math.abs(a - b) < tolerance;
const length = ([x, y, z]: Vector) => Math.hypot(x, y, z);
const degree = Math.PI / 180;

const home = {
  name: "Bosna i Hercegovina",
  latitude: whyMap.home.latitude,
  longitude: whyMap.home.longitude,
};
const cities = whyMap.cities.map(({ name, latitude, longitude }) => ({
  name,
  latitude,
  longitude,
}));
const scene = whyGlobeScene(home, cities);
const depth = (view: GlobeView, vector: Vector) => viewPoint(globeTurn(view), vector)[2];
const arcNamed = (name: string) => {
  const arc = scene.arcs.find((item) => item.name === name);
  assert.ok(arc, name);
  return arc;
};

test("every city of the map gets its own arc from home, in the map's order", () => {
  assert.equal(scene.arcs.length, whyMap.cities.length);
  assert.deepEqual(
    scene.arcs.map((arc) => arc.name),
    whyMap.cities.map((city) => city.name),
  );
  const start = globeVector(home.latitude, home.longitude);
  for (const [index, arc] of scene.arcs.entries()) {
    const city = whyMap.cities[index];
    assert.ok(city);
    assert.deepEqual(arc.from, start);
    assert.deepEqual(arc.to, globeVector(city.latitude, city.longitude));
  }
  // The globe paints every arc of the scene and the light runs along each of them.
  const globe = read("components/landing/WhyGlobe.tsx");
  assert.match(
    globe,
    /for \(const arc of scene\.arcs\) for \(const run of visibleRuns\(arc, table\)\)/,
  );
  assert.match(globe, /lightSchedule\(scene\.arcs, times\.light\)/);
  assert.match(globe, /const places = \[scene\.home, \.\.\.scene\.cities\]/);
});

test("an arc runs on the great circle from home to its city and ends on the ball", () => {
  for (const arc of scene.arcs) {
    const first = arcPoint(arc, 0);
    const last = arcPoint(arc, 1);
    assert.ok(close(length(first), 1, 1e-12) && close(length(last), 1, 1e-12), arc.name);
    for (const axis of [0, 1, 2] as const) {
      assert.ok(close(first[axis], arc.from[axis], 1e-12), arc.name);
      assert.ok(close(last[axis], arc.to[axis], 1e-12), arc.name);
    }
    // Every point lies in the plane of home, the city and the ball's centre.
    const [ax, ay, az] = arc.from;
    const [bx, by, bz] = arc.to;
    const normal: Vector = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    for (let t = 0; t <= 1; t += 0.125) {
      const [x, y, z] = arcPoint(arc, t);
      assert.ok(close(normal[0] * x + normal[1] * y + normal[2] * z, 0, 1e-12), arc.name);
    }
  }
});

test("an arc rises over the ball at its middle, higher the farther it reaches", () => {
  for (const arc of scene.arcs) {
    const middle = arcPoint(arc, 0.5);
    assert.ok(close(length(middle), 1 + arc.lift, 1e-12), arc.name);
    assert.ok(arc.lift > 0 && arc.lift <= highestArc, arc.name);
    // The middle stands right over the halfway point of the great circle.
    const sum: Vector = [arc.from[0] + arc.to[0], arc.from[1] + arc.to[1], arc.from[2] + arc.to[2]];
    const way = length(sum);
    for (const axis of [0, 1, 2] as const)
      assert.ok(close(middle[axis] / length(middle), sum[axis] / way, 1e-12), arc.name);
    // It climbs from home to the middle and comes down to the city.
    assert.ok(length(arcPoint(arc, 0.25)) > 1 && length(arcPoint(arc, 0.25)) < length(middle));
  }
  const byReach = [...scene.arcs].sort((a, b) => a.angle - b.angle);
  for (let i = 1; i < byReach.length; i++)
    assert.ok((byReach[i]?.lift ?? 0) > (byReach[i - 1]?.lift ?? 0), byReach[i]?.name);
  assert.ok(arcNamed("Chicago").lift > arcNamed("Stockholm").lift);
  assert.ok(arcNamed("Stockholm").lift > arcNamed("Berlin").lift);
  assert.ok(arcNamed("Berlin").lift > arcNamed("Beč").lift);
  assert.equal(arcLift(0), 0);
  assert.ok(arcLift(Math.PI) <= highestArc);
});

test("the ball hides what is behind it; a raised arc still shows beyond its rim", () => {
  assert.equal(canSee([0, 0, 1]), true);
  assert.equal(canSee([0.6, 0.6, 0.1]), true);
  assert.equal(canSee([0, 0, -1]), false);
  assert.equal(canSee([0.5, 0.4, -0.8]), false);
  // Behind the middle but outside the ball's outline: nothing stands in front of it.
  assert.equal(canSee([0.9, 0.5, -0.2]), true);
  // A city on the far side is hidden.
  const asia: GlobeView = { spin: -100 * degree, ...whyGlobeTilt };
  const chicago = arcNamed("Chicago");
  assert.ok(depth(asia, chicago.to) < 0);
  assert.equal(canSee(viewPoint(globeTurn(asia), chicago.to)), false);
  // Its arc is cut exactly where it goes behind the rim, and nothing behind is drawn.
  const table = globeTurn(asia);
  const runs = visibleRuns(chicago, table);
  assert.equal(runs.length, 1);
  const run = runs[0] ?? [];
  const at = (i: number) => [run[i] ?? 0, run[i + 1] ?? 0] as const;
  const [startX, startY] = at(0);
  const start = viewPoint(table, chicago.from);
  assert.ok(close(startX, start[0], 1e-12) && close(startY, start[1], 1e-12));
  const [endX, endY] = at(run.length - 2);
  assert.ok(close(Math.hypot(endX, endY), 1, 2e-3), `${Math.hypot(endX, endY)}`);
  for (let i = 0; i < run.length; i += 2) {
    const [x, y] = at(i);
    // Every drawn point is in front of the ball or outside its outline.
    assert.ok(
      Math.hypot(x, y) >= 1 - 2e-3 || canSee([x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y))]),
    );
  }
  // Facing home, every arc is drawn whole, from home to the city.
  const facingHome: GlobeView = { spin: -home.longitude * degree, ...whyGlobeTilt };
  for (const arc of scene.arcs.filter((item) => item.angle < 20 * degree)) {
    const whole = visibleRuns(arc, globeTurn(facingHome));
    assert.equal(whole.length, 1, arc.name);
    const points = whole[0] ?? [];
    const end = viewPoint(globeTurn(facingHome), arc.to);
    assert.ok(close(points[points.length - 2] ?? 0, end[0], 1e-12), arc.name);
  }
});

test("it rocks between Europe and the Atlantic and home never turns away", () => {
  assert.equal(rockLongitude(0), whyGlobeRock.east);
  assert.ok(close(rockLongitude(0.5), whyGlobeRock.west, 1e-9));
  assert.ok(close(rockLongitude(1), whyGlobeRock.east, 1e-9));
  const toronto = scene.cities.find((city) => city.name === "Toronto");
  const chicago = scene.cities.find((city) => city.name === "Chicago");
  const istanbul = scene.cities.find((city) => city.name === "Istanbul");
  assert.ok(toronto && chicago && istanbul);
  // Europe with Istanbul at one end, Toronto and Chicago well round at the other.
  assert.ok(depth(rockView(0), istanbul.vector) > 0.9);
  assert.ok(depth(rockView(0), scene.home.vector) > 0.9);
  assert.ok(depth(rockView(0.5), toronto.vector) > 0.6);
  assert.ok(depth(rockView(0.5), chicago.vector) > 0.6);
  let lowest = 1;
  let widest = 0;
  for (let i = 0; i <= 400; i++) {
    const view = rockView(i / 400);
    lowest = Math.min(lowest, depth(view, scene.home.vector));
    // Home sits above the middle of the ball, where 44°N is easy to see.
    const [, up] = viewPoint(globeTurn(view), scene.home.vector);
    assert.ok(up > 0.2 && up < 0.7, `phase ${i / 400}: ${up}`);
    for (const arc of scene.arcs)
      for (const run of visibleRuns(arc, globeTurn(view)))
        for (let k = 0; k < run.length; k += 2)
          widest = Math.max(widest, Math.hypot(run[k] ?? 0, run[k + 1] ?? 0));
  }
  assert.ok(lowest > 0.6, `home's depth ${lowest}`);
  // The raised arcs never reach past the square the ball sits in.
  assert.ok(widest * whyGlobeBall < 0.98, `${widest}`);
});

test("however it is turned, no arc reaches the edge of its square", () => {
  assert.ok((1 + highestArc) * whyGlobeBall <= 0.98);
  let widest = 0;
  for (let spin = 0; spin < 360; spin += 0.5) {
    const table = globeTurn({ spin: spin * degree, ...whyGlobeTilt });
    for (const arc of scene.arcs)
      for (const run of visibleRuns(arc, table))
        for (let k = 0; k < run.length; k += 2)
          widest = Math.max(widest, Math.abs(run[k] ?? 0), Math.abs(run[k + 1] ?? 0));
  }
  // In half-squares: the canvas ends at 1.
  assert.ok(widest * whyGlobeBall <= 0.98, `${widest * whyGlobeBall}`);
});

test("a mouse button let go outside the globe ends the press", () => {
  const globe = read("components/landing/WhyGlobe.tsx");
  assert.match(
    globe,
    /function move\(event: PointerEvent\) \{\s*if \(!press \|\| event\.pointerId !== press\.id\) return;[^}]*event\.pointerType === "mouse" && \(event\.buttons & 1\) === 0\) \{\s*cancel\(event\);\s*return;/,
  );
});

test("a drag's turn goes back the short way", () => {
  assert.ok(close(shortTurn(2 * Math.PI + 0.1), 0.1));
  assert.ok(close(shortTurn(-0.1), -0.1));
  assert.ok(close(shortTurn(Math.PI + 0.1), -Math.PI + 0.1));
  assert.ok(close(shortTurn(-6 * Math.PI - 0.3), -0.3));
  const turned = rockView(0.2, 0.5);
  assert.ok(close(turned.spin - rockView(0.2).spin, 0.5));
});

test("under reduced motion it stands still with every place in sight and no light", () => {
  const schedule = lightSchedule(scene.arcs, whyGlobeTimes.light);
  const one = globeMoment(scene, schedule, { still: true, phase: 0.1, clock: 300, offset: 0 });
  const two = globeMoment(scene, schedule, { still: true, phase: 0.7, clock: 9100, offset: 0 });
  assert.deepEqual(one.view, two.view);
  assert.deepEqual(one.view, stillView(scene));
  assert.equal(one.light, null);
  assert.equal(two.light, null);
  for (const place of [scene.home, ...scene.cities])
    assert.ok(depth(one.view, place.vector) > 0.6, place.name);
  // Every arc is drawn whole in the still view, from home to its city.
  for (const arc of scene.arcs) {
    const runs = visibleRuns(arc, globeTurn(one.view));
    assert.equal(runs.length, 1, arc.name);
    const points = runs[0] ?? [];
    const end = viewPoint(globeTurn(one.view), arc.to);
    assert.ok(close(points[points.length - 2] ?? 0, end[0], 1e-12), arc.name);
    assert.ok(close(points[points.length - 1] ?? 0, end[1], 1e-12), arc.name);
  }
  // A drag may still turn it.
  const dragged = globeMoment(scene, schedule, { still: true, phase: 0, clock: 0, offset: 0.4 });
  assert.ok(close(dragged.view.spin - one.view.spin, 0.4));
  // In motion the view follows the rock and the light runs.
  const moving = globeMoment(scene, schedule, { still: false, phase: 0.25, clock: 10, offset: 0 });
  assert.deepEqual(moving.view, rockView(0.25));
  assert.deepEqual(moving.light, lightAt(10, schedule));
  assert.notEqual(moving.light, null);
  // The component asks the browser, stops its frames and its ring when less motion is wanted.
  const globe = read("components/landing/WhyGlobe.tsx");
  assert.match(globe, /matchMedia\("\(prefers-reduced-motion: reduce\)"\)/);
  assert.match(globe, /if \(!still\) loop\(\);/);
  assert.match(globe, /if \(!still\) \{\s*const k = \(now % times\.pulse\)/);
});

test("a light runs from home along each arc in turn, and each city answers", () => {
  const schedule = lightSchedule(scene.arcs, 2400);
  assert.equal(schedule.trips.length, scene.arcs.length);
  let last = -1;
  for (const [index, trip] of schedule.trips.entries()) {
    assert.ok(trip.start > last);
    last = trip.start;
    assert.ok(trip.length >= 1200 && trip.length <= 2400);
    const middle = lightAt(trip.start + trip.length / 2, schedule);
    assert.equal(middle?.index, index);
    assert.equal(middle?.stage, "run");
    assert.ok(close(middle?.progress ?? 0, 0.5, 1e-9));
    const answer = lightAt(trip.start + trip.length + schedule.pause / 2, schedule);
    assert.equal(answer?.index, index);
    assert.equal(answer?.stage, "arrive");
    assert.ok(close(answer?.progress ?? 0, 0.5, 1e-9));
  }
  // The longest arc takes the whole trip; the light goes round again after the last city.
  const longest = schedule.trips[scene.arcs.indexOf(arcNamed("Chicago"))];
  assert.equal(longest?.length, 2400);
  const again = lightAt(schedule.cycle + 1, schedule);
  assert.equal(again?.index, 0);
  assert.ok(close(again?.progress ?? 0, lightAt(1, schedule)?.progress ?? 1, 1e-9));
  assert.equal(lightAt(0, schedule)?.index, 0);
  assert.equal(lightAt(Number.NaN, schedule), null);
  assert.equal(lightAt(10, lightSchedule([], 2400)), null);
});

/**
 * The names as the globe asks for them, about as wide as Manrope draws them: `asks` those placed
 * in this view (home and the cities on the near half), `everyone` all of them, home first, each
 * with how far it faces the viewer (z).
 */
function askNames(view: GlobeView, size: number) {
  const table = globeTurn(view);
  const centre = size / 2;
  const radius = centre * whyGlobeBall;
  const unit = Math.min(1.4, Math.max(0.8, size / 400));
  const homeR = Math.max(4, 5 * unit);
  const cityR = Math.max(2.4, 3 * unit);
  const small = size < whyGlobeSmall;
  const place = (vector: Vector) => {
    const [x, y, z] = viewPoint(table, vector);
    return { x: centre + x * radius, y: centre - y * radius, z };
  };
  const hub = place(scene.home.vector);
  const everyone: (NameAsk & { z: number })[] = [];
  const obstacles: Box[] = [];
  const around = (x: number, y: number, r: number) => ({
    left: x - r,
    top: y - r,
    right: x + r,
    bottom: y + r,
  });
  obstacles.push(around(hub.x, hub.y, homeR * 1.6));
  everyone.push({
    key: 0,
    x: hub.x,
    y: hub.y,
    width: home.name.length * (small ? 12 : 14) * 0.6,
    height: small ? 12 : 14,
    gap: homeR + 14,
    spots: homeSpots,
    distance: 0,
    z: hub.z,
  });
  for (const [index, city] of scene.cities.entries()) {
    const point = place(city.vector);
    if (point.z > 0) obstacles.push(around(point.x, point.y, cityR + 1.5));
    everyone.push({
      key: index + 1,
      x: point.x,
      y: point.y,
      width: city.name.length * (small ? 11 : 13) * 0.6,
      height: small ? 11 : 13,
      gap: cityR + 4,
      spots: spotsAwayFrom(point.x - hub.x, point.y - hub.y),
      distance: Math.hypot(point.x - hub.x, point.y - hub.y),
      z: point.z,
    });
  }
  const asks = everyone.filter((ask) => ask.key === 0 || ask.z > 0.08);
  const bounds = { left: 2, top: 2, right: size - 2, bottom: size - 2 };
  return { asks, everyone, obstacles, bounds };
}

test("names stand on the near half, inside the square and never over one another", () => {
  for (const size of [340, 360, 380, 400, 420, 440, 460, 480, 500, 520]) {
    let fewest = 8;
    for (let i = 0; i < 40; i++) {
      const view = i === 39 ? stillView(scene) : rockView(i / 40);
      const { asks, obstacles, bounds } = askNames(view, size);
      const spots = placeNames(asks, bounds, obstacles);
      const boxes: Box[] = [];
      for (const ask of asks) {
        const spot = spots.get(ask.key);
        if (!spot) continue;
        const box = labelBox(spot, ask);
        assert.ok(box.left >= bounds.left && box.right <= bounds.right, `${size} ${ask.key}`);
        assert.ok(box.top >= bounds.top && box.bottom <= bounds.bottom, `${size} ${ask.key}`);
        for (const other of boxes) assert.ok(!boxesMeet(box, other, 3), `${size} ${ask.key}`);
        for (const dot of obstacles) assert.ok(!boxesMeet(box, dot), `${size} ${ask.key}`);
        boxes.push(box);
      }
      // Home's name always finds a place.
      assert.ok(spots.get(0), `${size} home`);
      fewest = Math.min(fewest, boxes.length);
      // The still view never changes, so a name left out there would never be seen.
      if (i === 39 && size >= 360) assert.equal(boxes.length, 8, `${size}: still view`);
    }
    // On a desktop all eight names fit; on a phone at most one gives way for a while.
    assert.ok(fewest >= (size >= 500 ? 8 : 7), `${size}: ${fewest}`);
  }
});

test("a name keeps its spot while it fits, and gives way when there is no room", () => {
  const ask = { x: 100, y: 100, width: 40, height: 12, gap: 6, spots: spotsAwayFrom(-1, 0) };
  const bounds = { left: 0, top: 0, right: 400, bottom: 400 };
  assert.deepEqual(placeLabels([ask], bounds, []), ["left"]);
  assert.deepEqual(placeLabels([{ ...ask, previous: "below" }], bounds, []), ["below"]);
  // Nothing fits in a box too small for it.
  const tight = { left: 95, top: 95, right: 105, bottom: 105 };
  assert.deepEqual(placeLabels([ask], tight, []), [null]);
  // A second name at the same dot takes the next free spot.
  const both = placeLabels([ask, ask], bounds, []);
  assert.equal(both[0], "left");
  assert.ok(both[1] && both[1] !== "left");
  assert.ok(!boxesMeet(labelBox("left", ask), labelBox(both[1], ask), 3));
  // Names point away from home; sides win a tie with the corners.
  assert.equal(spotsAwayFrom(-10, 0)[0], "left");
  assert.equal(spotsAwayFrom(10, 2)[0], "right");
  assert.equal(spotsAwayFrom(0, -10)[0], "above");
  assert.equal(spotsAwayFrom(1, 12)[0], "below");
  assert.equal(homeSpots[0], "below");
});

test("a name that gives way fades out first, and the one taking its place waits for it", () => {
  // Two dots one over the other: the upper name moves under its dot, where the lower one stands.
  const upper = { x: 100, y: 100, width: 40, height: 12, gap: 6 };
  const lower = { x: 100, y: 130, width: 40, height: 12, gap: 6 };
  assert.ok(boxesMeet(labelBox("below", upper), labelBox("above", lower)));
  const frame = [
    { spot: "below", target: 1, ask: upper },
    { spot: null, target: 1, ask: lower },
  ] as const;
  const shown: ShownName[] = [
    { spot: "above", alpha: 1 },
    { spot: "above", alpha: 1 },
  ];
  let gone = false;
  for (let step = 0; step < 60; step++) {
    const [moved, leaving] = stepNames(shown, frame, 0.2);
    // The lower name fades out where it stood; until it is gone the upper one does not show.
    if (!leaving) gone = true;
    else assert.deepEqual(leaving, labelBox("above", lower));
    if (!gone) assert.equal(moved, null, `step ${step}`);
    assert.ok(!(moved && leaving && boxesMeet(moved, leaving)), `step ${step}`);
  }
  // In the end the upper name shows at its new spot and the lower one has let its spot go.
  assert.ok(gone);
  assert.equal(shown[0]?.spot, "below");
  assert.ok((shown[0]?.alpha ?? 0) > 0.99);
  assert.equal(shown[1]?.spot, null);
  assert.ok((shown[1]?.alpha ?? 1) < nameGone);
  // On the first frame and under reduced motion nothing fades: the names jump.
  const still: ShownName[] = [
    { spot: "above", alpha: 1 },
    { spot: "above", alpha: 1 },
  ];
  const [shownNow, goneNow] = stepNames(still, frame, 1);
  assert.deepEqual(shownNow, labelBox("below", upper));
  assert.equal(goneNow, null);
  assert.deepEqual(still, [
    { spot: "below", alpha: 1 },
    { spot: null, alpha: 0 },
  ]);
});

test("over a whole rock no two names ever show over one another, fades included", () => {
  const frames = 1200;
  // The fade of one frame at this rate, as the globe eases its names (WhyGlobe.tsx).
  const settle = 1 - Math.exp(-whyGlobeTimes.rock / frames / whyGlobeTimes.name);
  for (const size of [340, 520]) {
    const shown = Array.from(
      { length: 1 + scene.cities.length },
      (): ShownName => ({
        spot: null,
        alpha: 0,
      }),
    );
    for (let i = 0; i <= frames; i++) {
      const { asks, everyone, obstacles, bounds } = askNames(rockView(i / frames), size);
      const placed = placeNames(
        asks.map((ask) => ({ ...ask, previous: shown[ask.key]?.spot ?? null })),
        bounds,
        obstacles,
      );
      const boxes = stepNames(
        shown,
        everyone.map((ask) => ({
          spot: placed.get(ask.key) ?? null,
          target: Math.min(1, Math.max(0, (ask.z - 0.08) / 0.22)),
          ask,
        })),
        i === 0 ? 1 : settle,
      );
      const drawn = boxes.filter((box) => box !== null);
      for (const [index, box] of drawn.entries())
        for (const other of drawn.slice(index + 1))
          assert.ok(!boxesMeet(box, other), `${size}: frame ${i}`);
      // Home's name always shows.
      assert.ok(boxes[0], `${size}: frame ${i}`);
    }
  }
});

test("the globe moves on the motion tokens, and its fallbacks match them", () => {
  const css = read("app/motion.css");
  const token = (name: string) =>
    parseDurationMs(new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1] ?? null);
  assert.equal(token("--motion-why-rock"), whyGlobeTimes.rock);
  assert.equal(token("--motion-why-light"), whyGlobeTimes.light);
  assert.equal(token("--motion-why-return"), whyGlobeTimes.back);
  assert.equal(token("--why-globe-rest"), whyGlobeTimes.rest);
  assert.equal(token("--motion-ping"), whyGlobeTimes.pulse);
  assert.equal(token("--motion-why-fling"), whyGlobeTimes.fling);
  assert.equal(token("--motion-why-name"), whyGlobeTimes.name);
  assert.ok(token("--motion-why-globe-in"));
  // Slow and calm: one rock takes half a minute or more.
  assert.ok(whyGlobeTimes.rock >= 30000);
  const globe = read("components/landing/WhyGlobe.tsx");
  for (const name of [
    "--motion-why-rock",
    "--motion-why-light",
    "--motion-why-return",
    "--why-globe-rest",
    "--motion-ping",
    "--motion-why-fling",
    "--motion-why-name",
  ])
    assert.match(globe, new RegExp(`tokenMs\\("${name}"`), name);
  // No timing of its own beside them, and its curves are the stylesheet's.
  assert.doesNotMatch(globe, /Math\.exp\(-elapsed \/ \d/);
  assert.match(css, /--ease-in-out: cubic-bezier\(0\.77, 0, 0\.175, 1\);/);
  assert.match(globe, /const easeInOut = cubicBezier\(0\.77, 0, 0\.175, 1\);/);
  assert.match(globe, /import \{ cubicBezier, easeOut \} from "\.\.\/\.\.\/lib\/motion";/);
});

test("it draws only on the screen, keeps the page scrolling and cleans up after itself", () => {
  const globe = read("components/landing/WhyGlobe.tsx");
  assert.match(globe, /^"use client";/);
  assert.match(globe, /new IntersectionObserver\(/);
  assert.match(globe, /document\.visibilityState !== "visible"/);
  assert.match(globe, /Math\.min\(window\.devicePixelRatio \|\| 1, 2\)/);
  assert.match(globe, /new ResizeObserver\(/);
  assert.match(globe, /cancelAnimationFrame\(frame\)/);
  for (const [, name = ""] of globe.matchAll(/element\.addEventListener\("(\w+)"/g))
    assert.match(globe, new RegExp(`element\\.removeEventListener\\("${name}"`), name);
  // Up and down stay the page's: no default is ever prevented, the stylesheet lets the page pan.
  assert.doesNotMatch(globe, /preventDefault/);
  assert.doesNotMatch(globe, /three|webgl/i);
  const css = read("components/landing/landing-why.module.css");
  assert.match(css, /\.globe \{[^}]*touch-action: pan-y/);
  // The square is kept before any script runs, so nothing moves when the globe arrives.
  assert.match(css, /\.globe \{[^}]*aspect-ratio: 1;/);
  assert.match(css, /\.globe \{[^}]*width: min\(100%, 520px\);/);
  // Its colours are tokens, in both themes; the component holds none of its own.
  assert.doesNotMatch(globe, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  const globals = read("app/globals.css");
  for (const name of ["--landing-globe-a", "--landing-globe-dot", "--landing-globe-rim"]) {
    assert.match(globals, new RegExp(`:root \\{[^}]*${name}:`), name);
    assert.match(globals, new RegExp(`:root\\[data-theme="dark"\\] \\{[^}]*${name}:`), name);
  }
});

test("one picture for screen readers, with the still map and the canvas as decoration", () => {
  const globe = read("components/landing/WhyGlobe.tsx");
  assert.equal((globe.match(/role="img"/g) ?? []).length, 1);
  assert.match(globe, /role="img"\s+aria-label=\{label\}/);
  assert.match(globe, /<div className=\{styles\.still\} aria-hidden="true">/);
  // The still map stands in until the land has come, and stays where a canvas cannot be drawn.
  assert.match(globe, /data-globe=\{ready \? "on" : undefined\}/);
  assert.match(globe, /if \(!element \|\| !surface \|\| !context\) return;/);
  assert.match(globe, /\.catch\(\(\) => \{/);
});
