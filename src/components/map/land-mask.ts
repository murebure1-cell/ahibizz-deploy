import type { LandMask } from "../../lib/dot-globe";
import { decodeLand, landOutlineUrl } from "../../lib/globe-land";

let mask: Promise<LandMask> | null = null;

/**
 * The land of the world as a small flat picture, drawn once from the outlines the app ships and
 * shared by every dotted globe on a page (DotGlobe on the map, WhyGlobe on the landing page).
 * Runs in the browser only; a failed load is forgotten, so a later globe tries again.
 */
export function loadLandMask(): Promise<LandMask> {
  mask ??= fetch(landOutlineUrl)
    .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error("land"))))
    .then((buffer) => {
      const canvas = document.createElement("canvas");
      canvas.width = 720;
      canvas.height = 360;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("canvas");
      const sx = canvas.width / 360;
      const sy = canvas.height / 180;
      context.fillStyle = "#fff";
      context.beginPath();
      // Rings that cross the date line run past ±180, so each is also drawn one turn east and west.
      for (const offset of [-360, 0, 360])
        for (const ring of decodeLand(buffer)) {
          for (let i = 0; i < ring.length; i += 2) {
            const x = ((ring[i] ?? 0) + 180 + offset) * sx;
            const y = (90 - (ring[i + 1] ?? 0)) * sy;
            if (i === 0) context.moveTo(x, y);
            else context.lineTo(x, y);
          }
          context.closePath();
        }
      context.fill("evenodd");
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      return { width: canvas.width, height: canvas.height, data };
    })
    .catch((error: unknown) => {
      mask = null;
      throw error;
    });
  return mask;
}
