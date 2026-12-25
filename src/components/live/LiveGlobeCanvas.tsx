"use client";

import { type RefObject, useEffect, useRef } from "react";
import {
  createLiveGlobe,
  type LiveGlobe,
  liveGlobeCard,
  liveGlobeScreen,
} from "../../lib/live-globe";
import type { LivePlace } from "../../lib/live-totals";
import { loadLandMask } from "../map/land-mask";

/** Where AhiBizz started: the camera comes down here and the arcs go out from here. */
const home = { latitude: 44.1, longitude: 17.9 };

/**
 * The turning globe of "AhiBizz uživo". `onStart` is called when it starts to turn, so the numbers
 * roll with it; `globe` gives the parent the running globe. Decorative: the numbers say it all.
 */
export function LiveGlobeCanvas({
  look,
  places,
  className,
  globe,
  onStart,
}: {
  look: "screen" | "card";
  places: LivePlace[];
  className?: string;
  globe: RefObject<LiveGlobe | null>;
  onStart: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef(onStart);
  start.current = onStart;
  const seenPlaces = useRef(places);
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    let gone = false;
    let made: LiveGlobe | null = null;
    let played = false;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size = new ResizeObserver(() =>
      made?.resize(node.clientWidth, node.clientHeight, window.devicePixelRatio || 1),
    );
    let visible = false;
    let asked = false;
    const show = () => {
      made?.run(visible);
      if (!visible || !made || played) return;
      played = true;
      made.play();
      start.current();
    };
    // Nothing is loaded for a globe nobody has reached, such as the computer's card on a phone.
    const seen = new IntersectionObserver((entries) => {
      visible = entries.at(-1)?.isIntersecting ?? false;
      if (visible && !asked) {
        asked = true;
        load();
      }
      show();
    });
    const others = new Map(
      seenPlaces.current.filter((one) => one.country !== "BA").map((one) => [one.country, one]),
    );
    const load = () =>
      loadLandMask()
        .then((mask) => {
          if (gone) return;
          made = createLiveGlobe(node, {
            look: look === "screen" ? liveGlobeScreen : liveGlobeCard,
            isLand: (latitude, longitude) => {
              const x = Math.min(
                mask.width - 1,
                Math.floor(((longitude + 180) / 360) * mask.width),
              );
              const y = Math.min(
                mask.height - 1,
                Math.floor(((90 - latitude) / 180) * mask.height),
              );
              return (mask.data[(y * mask.width + x) * 4 + 3] ?? 0) > 127;
            },
            home,
            places: seenPlaces.current,
            abroad: [...others.values()].slice(0, 12),
            still,
          });
          globe.current = made;
          size.observe(node);
          show();
        })
        // Without the map the numbers still stand; they only roll at once.
        .catch(() => !gone && start.current());
    seen.observe(node);
    return () => {
      gone = true;
      size.disconnect();
      seen.disconnect();
      made?.destroy();
      globe.current = null;
    };
  }, [look, globe]);

  const dragged = useRef<number | null>(null);
  const drag =
    look === "screen"
      ? {
          onPointerDown: (event: React.PointerEvent) => {
            dragged.current = event.clientX;
            globe.current?.hold(true);
          },
          onPointerMove: (event: React.PointerEvent) => {
            if (dragged.current === null) return;
            globe.current?.turn(
              (event.clientX - dragged.current) / event.currentTarget.clientWidth,
            );
            dragged.current = event.clientX;
          },
          onPointerUp: () => {
            dragged.current = null;
            globe.current?.hold(false);
          },
          onPointerCancel: () => {
            dragged.current = null;
            globe.current?.hold(false);
          },
        }
      : {};
  return (
    <span aria-hidden="true" style={{ display: "contents" }}>
      <canvas ref={canvas} className={className} {...drag} />
    </span>
  );
}
