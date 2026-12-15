"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { globeTurn, type LandMask, landDots, type Vector } from "../../lib/dot-globe";
import { cubicBezier, easeOut } from "../../lib/motion";
import { tokenMs } from "../../lib/motion-tokens";
import {
  arcPoint,
  type Box,
  canSee,
  type GlobePlace,
  globeMoment,
  homeSpots,
  lightSchedule,
  type NameAsk,
  placeNames,
  type ShownName,
  shortTurn,
  spotsAwayFrom,
  stepNames,
  viewPoint,
  visibleRuns,
  whyGlobeBall,
  whyGlobeScene,
  whyGlobeSmall,
  whyGlobeTimes,
} from "../../lib/why-globe";
import { loadLandMask } from "../map/land-mask";
import styles from "./landing-why.module.css";

const fullTurn = Math.PI * 2;
const degree = Math.PI / 180;

/** The globe's colours, read from the names landing-why.module.css gives its tokens. */
const paletteNames = {
  ballA: "--why-globe-a",
  ballB: "--why-globe-b",
  ballC: "--why-globe-c",
  rim: "--why-globe-rim",
  rimClear: "--why-globe-rim-clear",
  air: "--why-globe-air",
  airClear: "--why-globe-air-clear",
  dot: "--why-globe-dot",
  home: "--why-globe-home",
  homeSoft: "--why-globe-home-soft",
  warm: "--why-globe-warm",
  spark: "--why-globe-spark",
  name: "--why-globe-name",
} as const;
type Palette = Record<keyof typeof paletteNames, string>;

/** `--ease-in-out` from motion.css; the rings use its `--ease-out` (lib/motion). */
const easeInOut = cubicBezier(0.77, 0, 0.175, 1);
/** 0 up to `low`, 1 from `high`, softly between. */
function smooth(low: number, high: number, value: number) {
  const k = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return k * k * (3 - 2 * k);
}

/**
 * The globe in "Zašto AhiBizz" (owner, 2026-12-03): the dotted ball of the app's map, turning
 * slowly between Europe and the Atlantic, with Bosnia and Herzegovina in mint and a coral arc to
 * each city of the diaspora, along which a light runs in turn. A sideways drag turns it and it
 * comes back to its rock after a pause; up and down are left to the page. It draws only while it
 * is on the screen and the tab is in view, and under reduced motion it stands still with every
 * place in sight. Until its land has come, and wherever a canvas cannot be drawn, `children`
 * (the still map) stands in its square. The whole square is one image for screen readers, named
 * by `label`; the canvas and the names painted on it are decoration.
 */
export function WhyGlobe({
  home,
  cities,
  label,
  children,
}: {
  home: GlobePlace;
  cities: readonly GlobePlace[];
  label: string;
  children: ReactNode;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const scene = useMemo(() => whyGlobeScene(home, cities), [home, cities]);

  useEffect(() => {
    const element = holder.current;
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    // Without a canvas the still map simply stays.
    if (!element || !surface || !context) return;
    const times = {
      rock: tokenMs("--motion-why-rock", whyGlobeTimes.rock),
      light: tokenMs("--motion-why-light", whyGlobeTimes.light),
      back: tokenMs("--motion-why-return", whyGlobeTimes.back),
      rest: tokenMs("--why-globe-rest", whyGlobeTimes.rest),
      pulse: tokenMs("--motion-ping", whyGlobeTimes.pulse),
      fling: tokenMs("--motion-why-fling", whyGlobeTimes.fling),
      name: tokenMs("--motion-why-name", whyGlobeTimes.name),
    };
    const schedule = lightSchedule(scene.arcs, times.light);
    const places = [scene.home, ...scene.cities];
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let still = motion.matches;
    let land: LandMask | null = null;
    let dots: Float32Array = new Float32Array(0);
    let dotStep = 0;
    let palette = {} as Palette;
    let font = "";
    let frame = 0;
    let last = 0;
    let onScreen = typeof IntersectionObserver === "undefined";
    let cancelled = false;
    /** How far the rock has gone, in rocks; the light's clock, in milliseconds. */
    let phase = 0;
    let clock = 0;
    /** The turn a drag added, in radians, and how fast it was still turning when let go. */
    let offset = 0;
    let velocity = 0;
    let restUntil = 0;
    let press: {
      id: number;
      x: number;
      y: number;
      lastX: number;
      at: number;
      turning: boolean;
    } | null = null;
    /** Where each name stands (home first) and how much of it shows, kept from frame to frame. */
    const names: ShownName[] = places.map(() => ({ spot: null, alpha: 0 }));
    let fresh = true;

    function readPalette() {
      const style = getComputedStyle(element as HTMLElement);
      const next = {} as Palette;
      for (const [key, name] of Object.entries(paletteNames) as [keyof Palette, string][])
        next[key] = style.getPropertyValue(name).trim();
      palette = next;
      font = style.fontFamily;
    }

    function draw(now: number, elapsed: number) {
      if (!land || !surface || !context) return;
      const size = surface.clientWidth;
      if (!size) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const pixels = Math.round(size * ratio);
      if (surface.width !== pixels || surface.height !== pixels) {
        surface.width = pixels;
        surface.height = pixels;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, size, size);
      // A larger globe takes finer dots, so the land keeps its grain.
      const step = size >= 440 ? 2.4 : 3;
      if (step !== dotStep) {
        dots = landDots(land, step);
        dotStep = step;
      }
      const centre = size / 2;
      const radius = centre * whyGlobeBall;
      const unit = Math.min(1.4, Math.max(0.8, size / 400));
      const { view, light } = globeMoment(scene, schedule, { still, phase, clock, offset });
      const table = globeTurn(view);
      const onScreenAt = (vector: Vector) => {
        const [x, y, z] = viewPoint(table, vector);
        return { x: centre + x * radius, y: centre - y * radius, z };
      };
      const trace = (run: number[]) => {
        for (let i = 0; i < run.length; i += 2) {
          const x = centre + (run[i] ?? 0) * radius;
          const y = centre - (run[i + 1] ?? 0) * radius;
          if (i === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
      };

      // The soft mint air round the ball, then the ball, lit from the upper left.
      const air = context.createRadialGradient(
        centre,
        centre,
        radius * 0.94,
        centre,
        centre,
        radius * 1.14,
      );
      air.addColorStop(0, palette.air);
      air.addColorStop(1, palette.airClear);
      context.fillStyle = air;
      context.beginPath();
      context.arc(centre, centre, radius * 1.14, 0, fullTurn);
      context.fill();
      const lightX = centre - radius * 0.32;
      const lightY = centre - radius * 0.44;
      const ball = context.createRadialGradient(lightX, lightY, 0, lightX, lightY, radius * 1.95);
      ball.addColorStop(0, palette.ballA);
      ball.addColorStop(0.58, palette.ballB);
      ball.addColorStop(1, palette.ballC);
      context.fillStyle = ball;
      context.beginPath();
      context.arc(centre, centre, radius, 0, fullTurn);
      context.fill();

      // The land as dots on the near half, smaller towards the rim as round marks on a ball are.
      const [xx = 0, xy = 0, xz = 0, yx = 0, yy = 0, yz = 0, zx = 0, zy = 0, zz = 0] = table;
      const dotSize = Math.max(0.8, 0.18 * dotStep * degree * radius);
      context.fillStyle = palette.dot;
      context.beginPath();
      for (let i = 0; i < dots.length; i += 3) {
        const x = dots[i] ?? 0;
        const y = dots[i + 1] ?? 0;
        const z = dots[i + 2] ?? 0;
        const depth = zx * x + zy * y + zz * z;
        if (depth <= 0.03) continue;
        const px = centre + (xx * x + xy * y + xz * z) * radius;
        const py = centre - (yx * x + yy * y + yz * z) * radius;
        const r = dotSize * (0.4 + 0.6 * depth);
        context.moveTo(px + r, py);
        context.arc(px, py, r, 0, fullTurn);
      }
      context.fill();
      const rim = context.createRadialGradient(
        centre,
        centre,
        radius * 0.58,
        centre,
        centre,
        radius,
      );
      rim.addColorStop(0, palette.rimClear);
      rim.addColorStop(1, palette.rim);
      context.fillStyle = rim;
      context.beginPath();
      context.arc(centre, centre, radius, 0, fullTurn);
      context.fill();

      // Home's soft mint field lies under the arcs, so the light is seen leaving home.
      const spots = places.map((place) => onScreenAt(place.vector));
      const homeR = Math.max(4, 5 * unit);
      const hub = spots[0] ?? { x: centre, y: centre, z: 0 };
      const homeFade = smooth(0, 0.18, hub.z);
      if (hub.z > 0) {
        context.globalAlpha = homeFade;
        context.fillStyle = palette.homeSoft;
        context.beginPath();
        context.arc(hub.x, hub.y, homeR * 2.4, 0, fullTurn);
        context.fill();
      }

      // The arcs, cut where they go behind the ball.
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = palette.warm;
      context.lineWidth = Math.max(1.1, 1.35 * unit);
      context.globalAlpha = 0.8;
      context.beginPath();
      for (const arc of scene.arcs) for (const run of visibleRuns(arc, table)) trace(run);
      context.stroke();
      context.globalAlpha = 1;

      // The light: a short tail brightening to its head; when it arrives, the city answers.
      const cityR = Math.max(2.4, 3 * unit);
      const arc = light ? scene.arcs[light.index] : undefined;
      if (light && arc && light.stage === "run") {
        const head = easeInOut(light.progress);
        const tail = Math.max(0, head - Math.min(0.45, (10 * degree) / Math.max(arc.angle, 1e-6)));
        const parts = 5;
        context.strokeStyle = palette.spark;
        context.lineWidth = Math.max(1.8, 2.3 * unit);
        for (let part = 0; part < parts; part++) {
          context.globalAlpha = (part + 1) / parts;
          context.beginPath();
          const from = tail + ((head - tail) * part) / parts;
          const to = tail + ((head - tail) * (part + 1)) / parts;
          for (const run of visibleRuns(arc, table, from, to)) trace(run);
          context.stroke();
        }
        const tip = viewPoint(table, arcPoint(arc, head));
        if (canSee(tip)) {
          context.globalAlpha = 1;
          context.shadowColor = palette.warm;
          context.shadowBlur = 12 * unit;
          context.fillStyle = palette.spark;
          context.beginPath();
          context.arc(
            centre + tip[0] * radius,
            centre - tip[1] * radius,
            Math.max(2.2, 2.7 * unit),
            0,
            fullTurn,
          );
          context.fill();
          context.shadowBlur = 0;
        }
      } else if (light && arc) {
        const city = onScreenAt(arc.to);
        if (city.z > 0) {
          context.globalAlpha = 0.7 * (1 - light.progress) * smooth(0, 0.2, city.z);
          context.strokeStyle = palette.warm;
          context.lineWidth = Math.max(1, 1.2 * unit);
          context.beginPath();
          context.arc(city.x, city.y, cityR + 9 * unit * easeOut(light.progress), 0, fullTurn);
          context.stroke();
        }
      }
      context.globalAlpha = 1;

      // The cities: coral dots with a thin ring of the ball's colour.
      for (const point of spots.slice(1)) {
        if (point.z <= 0) continue;
        context.globalAlpha = smooth(0, 0.18, point.z);
        context.strokeStyle = palette.ballB;
        context.lineWidth = Math.max(1.2, 1.5 * unit);
        context.fillStyle = palette.warm;
        context.beginPath();
        context.arc(point.x, point.y, cityR, 0, fullTurn);
        context.stroke();
        context.fill();
      }

      // Home on top: a ring that keeps pinging out (none under reduced motion), then the dot.
      if (hub.z > 0) {
        const fade = homeFade;
        if (!still) {
          const k = (now % times.pulse) / times.pulse;
          context.globalAlpha = fade * 0.6 * (1 - k);
          context.strokeStyle = palette.home;
          context.lineWidth = Math.max(1, 1.3 * unit);
          context.beginPath();
          context.arc(hub.x, hub.y, homeR * (1.4 + 2.6 * easeOut(k)), 0, fullTurn);
          context.stroke();
        }
        context.globalAlpha = fade;
        context.strokeStyle = palette.ballB;
        context.lineWidth = Math.max(1.6, 2.2 * unit);
        context.fillStyle = palette.home;
        context.beginPath();
        context.arc(hub.x, hub.y, homeR, 0, fullTurn);
        context.stroke();
        context.fill();
        context.globalAlpha = 1;
      }

      // The names: only on the near half, fading towards the rim, never over one another.
      const small = size < whyGlobeSmall;
      const fonts = [
        { font: `800 ${small ? 12 : 14}px ${font}`, height: small ? 12 : 14 },
        { font: `700 ${small ? 11 : 13}px ${font}`, height: small ? 11 : 13 },
      ] as const;
      const items = places.map((place, index) => {
        const point = spots[index] ?? { x: 0, y: 0, z: 0 };
        const { font: face, height } = fonts[index === 0 ? 0 : 1];
        context.font = face;
        return {
          name: place.name,
          face,
          z: point.z,
          ask: {
            key: index,
            x: point.x,
            y: point.y,
            width: context.measureText(place.name).width,
            height,
            // Home's name stands well under it, as on the flat map, which leaves the cities room.
            gap: index === 0 ? homeR + 14 : cityR + 4,
            spots: index === 0 ? homeSpots : spotsAwayFrom(point.x - hub.x, point.y - hub.y),
            previous: names[index]?.spot ?? null,
            distance: index === 0 ? 0 : Math.hypot(point.x - hub.x, point.y - hub.y),
          } satisfies NameAsk,
        };
      });
      const obstacles: Box[] = [];
      const around = (x: number, y: number, r: number) => ({
        left: x - r,
        top: y - r,
        right: x + r,
        bottom: y + r,
      });
      if (hub.z > 0) obstacles.push(around(hub.x, hub.y, homeR * 1.6));
      for (const point of spots.slice(1))
        if (point.z > 0) obstacles.push(around(point.x, point.y, cityR + 1.5));
      const placed = placeNames(
        items.filter((item) => item.z > 0.08).map((item) => item.ask),
        { left: 2, top: 2, right: size - 2, bottom: size - 2 },
        obstacles,
      );
      // The first frame shows the names at once; after it they fade in and out, and a name that
      // takes the place of one fading out waits until that one is gone.
      const settle = still || fresh ? 1 : 1 - Math.exp(-elapsed / times.name);
      fresh = false;
      const boxes = stepNames(
        names,
        items.map((item, index) => ({
          spot: placed.get(index) ?? null,
          target: smooth(0.08, 0.3, item.z),
          ask: item.ask,
        })),
        settle,
      );
      context.textAlign = "left";
      context.textBaseline = "middle";
      context.lineJoin = "round";
      context.lineWidth = 3;
      context.strokeStyle = palette.ballB;
      for (const [index, item] of items.entries()) {
        const shown = names[index];
        const box = boxes[index];
        if (!shown || !box) continue;
        context.font = item.face;
        context.globalAlpha = shown.alpha;
        // A halo of the ball's colour keeps a name readable over the dots and the arcs.
        context.strokeText(item.name, box.left, box.top + item.ask.height / 2);
        context.fillStyle = index === 0 ? palette.home : palette.name;
        context.fillText(item.name, box.left, box.top + item.ask.height / 2);
      }
      context.globalAlpha = 1;
    }

    function tick(now: number) {
      frame = 0;
      const elapsed = last ? Math.min(64, now - last) : 0;
      last = now;
      if (!still) {
        clock += elapsed;
        if (press?.turning) {
          // A finger or the mouse holds it.
        } else if (Math.abs(velocity) > 0.00002) {
          offset += velocity * elapsed;
          velocity *= Math.exp(-elapsed / times.fling);
          restUntil = now + times.rest;
        } else if (now >= restUntil) {
          phase = (phase + elapsed / times.rock) % 1;
          // After a drag it glides back to its rock the short way.
          if (offset !== 0) {
            offset = shortTurn(offset) * Math.exp(-elapsed / (times.back / 3));
            if (Math.abs(offset) < 0.0005) offset = 0;
          }
        }
      }
      draw(now, elapsed);
      if (!still) loop();
    }
    function loop() {
      if (cancelled || !land || !onScreen || document.visibilityState !== "visible") return;
      frame = requestAnimationFrame(tick);
    }
    /** Draws the next frame; while it moves, the frames go on from there by themselves. */
    function wake() {
      if (frame) return;
      last = 0;
      loop();
    }

    let asked = false;
    function fetchLand() {
      if (asked) return;
      asked = true;
      loadLandMask()
        .then((mask) => {
          if (cancelled) return;
          land = mask;
          readPalette();
          // The first frame is painted before the globe takes over from the still map.
          draw(performance.now(), 0);
          setReady(true);
          wake();
        })
        .catch(() => {
          // The still map stays.
        });
    }

    function down(event: PointerEvent) {
      if (!event.isPrimary || !land || (event.pointerType === "mouse" && event.button !== 0))
        return;
      press = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        lastX: event.clientX,
        at: event.timeStamp,
        turning: false,
      };
    }
    function move(event: PointerEvent) {
      if (!press || event.pointerId !== press.id) return;
      // A mouse button let go outside the globe sends no pointerup here: the press ends now.
      if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
        cancel(event);
        return;
      }
      if (!press.turning) {
        const dx = event.clientX - press.x;
        const dy = event.clientY - press.y;
        // Up and down belong to the page (touch-action: pan-y), so the globe lets go.
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          press = null;
          return;
        }
        if (Math.abs(dx) < 6) return;
        press.turning = true;
        press.lastX = event.clientX;
        press.at = event.timeStamp;
        velocity = 0;
        try {
          element?.setPointerCapture(event.pointerId);
        } catch {
          // Capture is a nicety; without it the turn still follows while over the globe.
        }
        return;
      }
      const radius = Math.max(1, ((surface?.clientWidth ?? 0) / 2) * whyGlobeBall);
      const turned = (event.clientX - press.lastX) / radius;
      offset += turned;
      velocity = still ? 0 : turned / Math.max(8, event.timeStamp - press.at);
      press.lastX = event.clientX;
      press.at = event.timeStamp;
      wake();
    }
    function up(event: PointerEvent) {
      if (!press || event.pointerId !== press.id) return;
      const turned = press.turning;
      // A finger that rested before lifting leaves the globe where it is.
      if (turned && event.timeStamp - press.at > 90) velocity = 0;
      press = null;
      // Only a turn makes it rest; a tap, or a swipe the page took for scrolling, changes nothing.
      if (!turned) return;
      restUntil = performance.now() + times.rest;
      wake();
    }
    function cancel(event: PointerEvent) {
      if (!press || event.pointerId !== press.id) return;
      const turned = press.turning;
      press = null;
      if (!turned) return;
      velocity = 0;
      restUntil = performance.now() + times.rest;
      wake();
    }

    readPalette();
    // The land is fetched once the globe comes near the screen, and drawn only while it is on it.
    const near =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              if (!entries.some((entry) => entry.isIntersecting)) return;
              near?.disconnect();
              fetchLand();
            },
            { rootMargin: "800px 0px" },
          );
    if (near) near.observe(element);
    else fetchLand();
    const seen =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            onScreen = Boolean(entries[entries.length - 1]?.isIntersecting);
            wake();
          });
    seen?.observe(element);
    const shown = () => wake();
    document.addEventListener("visibilitychange", shown);
    document.fonts?.addEventListener("loadingdone", shown);
    const theme = new MutationObserver(() => {
      readPalette();
      wake();
    });
    theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    const resized = new ResizeObserver(shown);
    resized.observe(surface);
    const changed = () => {
      still = motion.matches;
      velocity = 0;
      wake();
    };
    motion.addEventListener("change", changed);
    // Zoom, or another screen, changes the pixels without changing the square: draw again.
    let sharpness: MediaQueryList | null = null;
    const resharpen = () => {
      sharpness?.removeEventListener("change", resharpen);
      sharpness = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      sharpness.addEventListener("change", resharpen);
      wake();
    };
    resharpen();
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", cancel);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      near?.disconnect();
      seen?.disconnect();
      theme.disconnect();
      resized.disconnect();
      document.removeEventListener("visibilitychange", shown);
      document.fonts?.removeEventListener("loadingdone", shown);
      motion.removeEventListener("change", changed);
      sharpness?.removeEventListener("change", resharpen);
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", cancel);
    };
  }, [scene]);

  return (
    <div
      ref={holder}
      className={styles.globe}
      role="img"
      aria-label={label}
      data-globe={ready ? "on" : undefined}
    >
      <div className={styles.still} aria-hidden="true">
        {children}
      </div>
      <canvas ref={canvas} className={styles.canvas} />
    </div>
  );
}
