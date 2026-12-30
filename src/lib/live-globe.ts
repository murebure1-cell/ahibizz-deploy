/**
 * The globe of "AhiBizz uživo" (the owner's drawing of 2026-12-25), drawn on a canvas: the dotted
 * Earth turns fast and comes down over the home city, a wave of light runs out over the dots, the
 * places with businesses light up and arcs reach the other countries. It imports nothing, because
 * the Play app runs this same code in a web view (its scripts/uzivo-globus.mjs copies it).
 */
export type GlobePoint = { latitude: number; longitude: number };
export type LiveGlobeLook = {
  /** Radius over the canvas's width, before and after the camera comes down. */
  radius: [number, number];
  /** The centre: across, then down before and after, over the width and the height. */
  x: number;
  y: [number, number];
  /** How long the turn and the way down take, in milliseconds. */
  landing: number;
  stars: number;
};
export const liveGlobeScreen: LiveGlobeLook = {
  radius: [0.4, 1.18],
  x: 0.5,
  y: [0.27, 0.56],
  landing: 2600,
  stars: 70,
};
/** The whole planet, to be turned by the finger (the app's screen "Uživo", 2026-12-29). */
export const liveGlobePlanet: LiveGlobeLook = {
  radius: [0.3, 0.4],
  x: 0.5,
  y: [0.54, 0.54],
  landing: 2600,
  stars: 70,
};
export const liveGlobeCard: LiveGlobeLook = {
  radius: [0.24, 0.62],
  x: 0.74,
  y: [0.42, 0.93],
  landing: 2000,
  stars: 0,
};

type V3 = [number, number, number];
type Beam = { at: number; v: V3; height: number; stays: boolean };

export function createLiveGlobe(
  canvas: HTMLCanvasElement,
  options: {
    look: LiveGlobeLook;
    isLand: (latitude: number, longitude: number) => boolean;
    /** Where the camera comes down and the arcs start. */
    home: GlobePoint;
    /** Places with businesses, and one place in each other country. */
    places: GlobePoint[];
    abroad: GlobePoint[];
    /** Reduced motion: the last picture at once, and no turning. */
    still: boolean;
    /** The finger turns it every way and it stays there; without it the globe comes back home. */
    free?: boolean;
  },
) {
  const { look, home, still, free = false } = options;
  const context = canvas.getContext("2d");
  const degree = Math.PI / 180;
  const vector = ({ latitude, longitude }: GlobePoint): V3 => {
    const phi = latitude * degree;
    const lambda = longitude * degree;
    return [Math.cos(phi) * Math.sin(lambda), Math.sin(phi), Math.cos(phi) * Math.cos(lambda)];
  };
  const between = (a: V3, b: V3) =>
    Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  const homeVector = vector(home);
  const abroad = options.abroad.map(vector);

  // The dots: an even spiral over the ball, only where there is land; the fourth number is how far
  // the dot is from home, for the wave.
  const found: number[] = [];
  const all = 27_000;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < all; i++) {
    const latitude = Math.asin(1 - (2 * (i + 0.5)) / all) / degree;
    const longitude = (((((i * golden) / degree) % 360) + 540) % 360) - 180;
    if (latitude < -58 || !options.isLand(latitude, longitude)) continue;
    const v = vector({ latitude, longitude });
    found.push(v[0], v[1], v[2], between(v, homeVector));
  }
  const dots = Float32Array.from(found);
  const stars = Array.from({ length: look.stars }, (_, i) => ({
    x: (i * 0.61803) % 1,
    y: (i * 0.37771) % 0.72,
    size: 0.5 + ((i * 7) % 5) / 4,
    phase: i,
  }));
  const shades = [
    "rgba(176,190,186,.13)",
    "rgba(176,190,186,.22)",
    "rgba(182,196,190,.32)",
    "rgba(190,203,196,.42)",
    "rgba(200,211,203,.52)",
    "rgba(60,190,136,.55)",
    "rgba(76,198,142,.8)",
    "#D9BE82",
    "#FBEBC6",
  ].map((fill) => {
    const dot = document.createElement("canvas");
    dot.width = 24;
    dot.height = 24;
    const pen = dot.getContext("2d");
    if (pen) {
      pen.fillStyle = fill;
      pen.beginPath();
      pen.arc(12, 12, 11, 0, 7);
      pen.fill();
    }
    return dot;
  });

  const clamp = (t: number) => Math.max(0, Math.min(1, t));
  const out = (t: number) => 1 - (1 - t) ** 4;
  const inOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
  let width = 0;
  let height = 0;
  let ratio = 1;
  let started = 0;
  let turned = 0;
  let held = false;
  // Of a free globe: how far it is leant by the finger, its speed in one frame, and what a pixel turns.
  let tilt = 0;
  let speed = [0, 0];
  let movedAt = 0;
  let shownRadius = 1;
  let frame = 0;
  let running = false;
  let lastWave = 0;
  let waves: { at: number; power: number }[] = [];
  let beams: Beam[] = [];
  let timers: ReturnType<typeof setTimeout>[] = [];

  function wave(power: number, delay = 0) {
    waves.push({ at: performance.now() + delay, power });
  }
  function beam(point: GlobePoint, tall: number, stays: boolean) {
    beams.push({ at: performance.now(), v: vector(point), height: tall, stays });
  }

  function draw(now: number) {
    if (!context || !width) return;
    const c = context;
    const since = still ? 1e6 : started ? now - started : 0;
    const landed = since > look.landing;
    const progress = clamp(since / look.landing);
    if (free && !held) {
      turned += speed[0] as number;
      tilt += speed[1] as number;
      speed = speed.map((one) => one * 0.95);
    } else if (!held) turned *= 0.965;
    const zoom = inOut(clamp((since - look.landing * 0.28) / (look.landing * 0.78)));
    const arrival = out(clamp(since / 900));
    const radius =
      width * (look.radius[0] + (look.radius[1] - look.radius[0]) * zoom) * (0.55 + 0.45 * arrival);
    shownRadius = radius;
    const cx = width * look.x;
    const cy = height * (look.y[0] + (look.y[1] - look.y[0]) * zoom);
    const spin =
      -home.longitude * degree -
      (1 - out(progress)) * Math.PI * 4.2 +
      (landed && !still ? Math.sin((since - look.landing) / 5200) * 0.13 : 0) +
      turned;
    const upright = (16 - 7 * zoom) * degree;
    // Never over a pole: the globe would stand on its head.
    tilt = Math.max(-1.35 - upright, Math.min(1.35 - upright, tilt));
    const lean = upright + tilt;
    const cs = Math.cos(spin);
    const ss = Math.sin(spin);
    const ce = Math.cos(lean);
    const se = Math.sin(lean);
    const project = (v: V3): V3 => {
      const x = v[0] * cs + v[2] * ss;
      const z = v[2] * cs - v[0] * ss;
      return [cx + x * radius, cy - (v[1] * ce - z * se) * radius, z * ce + v[1] * se];
    };

    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, width, height);
    c.fillStyle = "#fff";
    for (const star of stars) {
      c.globalAlpha = 0.16 + 0.3 * Math.abs(Math.sin(now / 1500 + star.phase));
      c.fillRect(star.x * width, star.y * height, star.size, star.size);
    }
    c.globalAlpha = 1;

    const air = c.createRadialGradient(cx, cy, radius * 0.9, cx, cy, radius * 1.22);
    air.addColorStop(0, `rgba(60,203,143,${0.34 * arrival})`);
    air.addColorStop(0.35, `rgba(60,203,143,${0.12 * arrival})`);
    air.addColorStop(1, "rgba(60,203,143,0)");
    c.fillStyle = air;
    c.fillRect(0, 0, width, height);
    const ball = c.createRadialGradient(
      cx - radius * 0.35,
      cy - radius * 0.5,
      radius * 0.05,
      cx,
      cy,
      radius,
    );
    ball.addColorStop(0, "#1c302c");
    ball.addColorStop(0.6, "#0e1716");
    ball.addColorStop(1, "#080a0d");
    c.fillStyle = ball;
    c.globalAlpha = arrival;
    c.beginPath();
    c.arc(cx, cy, radius, 0, 7);
    c.fill();

    waves = waves.filter((one) => now - one.at < 2600);
    const fronts = waves
      .filter((one) => now > one.at)
      .map((one) => {
        const t = (now - one.at) / 2600;
        return { reach: out(t) * 1.25, light: (1 - t) * one.power };
      });
    const base = Math.max(1, radius * 0.0057);
    for (let i = 0; i < dots.length; i += 4) {
      const x = dots[i] as number;
      const y = dots[i + 1] as number;
      const z = dots[i + 2] as number;
      const away = dots[i + 3] as number;
      const turnedZ = z * cs - x * ss;
      const facing = turnedZ * ce + y * se;
      if (facing < 0.02) continue;
      const px = cx + (x * cs + z * ss) * radius;
      const py = cy - (y * ce - turnedZ * se) * radius;
      if (px < -4 || px > width + 4 || py < -4 || py > height + 4) continue;
      let light = landed ? Math.exp(-away * away * 420) * 0.75 : 0;
      for (const front of fronts) {
        const q = (away - front.reach) / 0.055;
        if (q > -3 && q < 3) light += Math.exp(-q * q) * front.light;
      }
      light = Math.min(1, light);
      const shade =
        light > 0.12 ? 5 + Math.min(3, Math.floor(light * 4)) : Math.min(4, Math.floor(facing * 5));
      const size = base * (0.55 + 0.6 * facing) * (1 + light * 0.75) * 2.18;
      c.drawImage(shades[shade] as HTMLCanvasElement, px - size / 2, py - size / 2, size, size);
    }
    c.globalAlpha = 1;

    c.lineCap = "round";
    const arcs = since - look.landing - 300;
    abroad.forEach((target, index) => {
      const time = arcs - index * 260;
      if (time < 0) return;
      const grown = out(clamp(time / 1100));
      const angle = between(homeVector, target);
      const sine = Math.sin(angle) || 1;
      const lift = Math.min(0.32, 0.1 + angle * 0.3);
      const line = (from: number, to: number, thickness: number, alpha: number) => {
        c.beginPath();
        for (let j = 0; j <= 26; j++) {
          const t = from + ((to - from) * j) / 26;
          const a = Math.sin((1 - t) * angle) / sine;
          const b = Math.sin(t * angle) / sine;
          const up = 1 + lift * Math.sin(Math.PI * t);
          const p = project([
            (homeVector[0] * a + target[0] * b) * up,
            (homeVector[1] * a + target[1] * b) * up,
            (homeVector[2] * a + target[2] * b) * up,
          ]);
          if (j) c.lineTo(p[0], p[1]);
          else c.moveTo(p[0], p[1]);
        }
        c.lineWidth = thickness;
        c.strokeStyle = `rgba(230,201,143,${alpha})`;
        c.stroke();
      };
      const end = project(target);
      if (end[2] < 0) return;
      line(0, grown, 1.6, 0.5);
      const run = ((time - 1100) % 3400) / 1500;
      if (still) {
        // No light runs along the arc.
      } else if (time < 1100) line(Math.max(0, grown - 0.25), grown, 3.2, 1);
      else if (run < 1.25) line(clamp(run - 0.25), clamp(run), 3, 0.95);
      if (grown > 0.95) {
        c.fillStyle = "#F0D9A6";
        c.beginPath();
        c.arc(end[0], end[1], 3.4, 0, 7);
        c.fill();
      }
    });

    beams = beams.filter((one) => one.stays || now - one.at < 2600);
    for (const one of beams) {
      const time = (now - one.at) / 1000;
      const up = still ? 1 : out(clamp(time / 0.6));
      const alpha = one.stays
        ? 0.55 + 0.2 * Math.sin(still ? 0 : now / 700 + one.height * 9)
        : 1 - clamp((time - 1.4) / 1.2);
      const foot = project(one.v);
      if (foot[2] < 0) continue;
      const tall = 1 + (one.stays ? 0.05 : 0.34) * one.height * up;
      const top = project([one.v[0] * tall, one.v[1] * tall, one.v[2] * tall]);
      const light = c.createLinearGradient(foot[0], foot[1], top[0], top[1] + 0.01);
      light.addColorStop(0, `rgba(251,235,198,${alpha})`);
      light.addColorStop(1, "rgba(230,201,143,0)");
      c.strokeStyle = light;
      c.lineWidth = one.stays ? 2 : 5;
      c.beginPath();
      c.moveTo(foot[0], foot[1]);
      c.lineTo(top[0], top[1]);
      c.stroke();
      c.fillStyle = `rgba(251,235,198,${alpha})`;
      c.beginPath();
      c.arc(foot[0], foot[1], one.stays ? 1.8 : 4.5, 0, 7);
      c.fill();
      if (one.stays) continue;
      for (const delay of [0, 0.25]) {
        const t = (time - delay) / 1.4;
        if (t <= 0 || t >= 1) continue;
        c.strokeStyle = `rgba(230,201,143,${(1 - t) * 0.8})`;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(foot[0], foot[1], out(t) * 64, 0, 7);
        c.stroke();
      }
    }
    if (landed && !still && now - lastWave > 4200) {
      lastWave = now;
      wave(0.5);
    }
  }

  function loop(now: number) {
    draw(now);
    frame = running && !still ? requestAnimationFrame(loop) : 0;
  }
  function lights() {
    options.places.slice(0, 24).forEach((place, index) => {
      timers.push(
        setTimeout(
          () => {
            beam(place, 0.5 + (index % 3) * 0.18, true);
            if (still) draw(performance.now());
          },
          still ? 0 : look.landing + 200 + index * 60,
        ),
      );
    });
  }
  function clear() {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  }

  return {
    /** The canvas's size on the page; call it again when that changes. */
    resize(nextWidth: number, nextHeight: number, pixelRatio: number) {
      width = nextWidth;
      height = nextHeight;
      ratio = Math.min(1.5, pixelRatio);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      draw(performance.now());
    },
    /** From the start: the turn, the way down, the wave and the lights. */
    play() {
      clear();
      started = performance.now();
      waves = [];
      beams = [];
      turned = 0;
      tilt = 0;
      speed = [0, 0];
      timers.push(
        setTimeout(() => {
          wave(1);
          wave(0.6, 260);
        }, look.landing),
      );
      lights();
      if (still) draw(performance.now());
    },
    /** Somebody new: a tall light over the place, or only the wave when there is no place. */
    greet(point: GlobePoint | null) {
      if (still) return;
      if (point) beam(point, 1, false);
      wave(1.1, 120);
    },
    /** Turned by the finger, by a share of the canvas's width. */
    turn(share: number) {
      turned += share * 1.9;
    },
    /** A free globe under the finger, in pixels: the place it holds stays under it. */
    drag(across: number, down: number) {
      speed = [across / shownRadius, down / shownRadius];
      turned += speed[0] as number;
      tilt += speed[1] as number;
      movedAt = performance.now();
      if (still) draw(movedAt);
    },
    hold(next: boolean) {
      held = next;
      // Let go after a rest it stays; let go in a move it runs on and slows down.
      if (next || still || performance.now() - movedAt > 80) speed = [0, 0];
    },
    /** Drawing goes on only while the globe is seen. */
    run(next: boolean) {
      if (running === next) return;
      running = next;
      if (next && !frame) frame = requestAnimationFrame(loop);
      if (!next) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    },
    destroy() {
      clear();
      running = false;
      cancelAnimationFrame(frame);
    },
  };
}
export type LiveGlobe = ReturnType<typeof createLiveGlobe>;
