import { createHmac } from "node:crypto";
import { readGoogleMapsKey } from "../lib/google-maps";
import { isLocale, type Locale, negotiateLocale } from "../lib/i18n/locales";
import { countAttempt } from "./auth/attempt-limit";
import { readAuthConfiguration } from "./auth/config";
import { authIpAddressHeaders } from "./auth/ingress";
import { getAuthDatabasePool, getAuthService } from "./auth/service";
import { DirectoryAccessError, getPublicDirectoryService } from "./directory";

/*
 * The way to a business for the Play app's "Upute" panel. The web asks Google from the browser
 * (components/map/Directions.tsx); the app asks here, and this asks Google's Routes API with the
 * same GOOGLE_MAPS_API_KEY. Without a key it answers ROUTE_UNAVAILABLE and the app keeps its
 * straight line.
 */

export type RouteMode = "driving" | "walking";
type Point = { latitude: number; longitude: number };
export type RouteStep = { instruction: string; maneuver: string; metres: number };
type GoogleRoute = { metres: number; seconds: number; points: Point[]; steps: RouteStep[] };

const routesUrl = "https://routes.googleapis.com/directions/v2:computeRoutes";
const fieldMask =
  "routes.distanceMeters,routes.duration,routes.polyline,routes.legs.steps.distanceMeters,routes.legs.steps.navigationInstruction";
/** Each Google answer costs money: per person (or trusted IP), and for all unknown guests together. */
export const routeLimits = {
  person: { windowSeconds: 60 * 60, max: 60 },
  guests: { windowSeconds: 60 * 60, max: 600 },
};
const cacheMs = 5 * 60 * 1000;
const cacheMax = 500;
const cache = new Map<string, { at: number; route: GoogleRoute }>();

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

const coordinate = /^-?\d{1,3}(?:\.\d{1,8})?$/;

/** `from=lat,lng`, `mode=driving|walking` (driving by default) and an optional `lang`; nothing else. */
export function readRouteQuery(
  url: URL,
  acceptLanguage: string | null,
): { from: Point; mode: RouteMode; language: Locale } | null {
  const allowed = ["from", "mode", "lang"];
  const keys = [...url.searchParams.keys()];
  if (keys.some((key) => !allowed.includes(key)) || new Set(keys).size !== keys.length) return null;
  const [lat = "", lng = "", ...rest] = (url.searchParams.get("from") ?? "").split(",");
  if (rest.length || !coordinate.test(lat) || !coordinate.test(lng)) return null;
  // Four decimals (about ten metres) are plenty for a start, and let a repeated ask hit the cache.
  const from = {
    latitude: Math.round(Number(lat) * 1e4) / 1e4,
    longitude: Math.round(Number(lng) * 1e4) / 1e4,
  };
  if (Math.abs(from.latitude) > 90 || Math.abs(from.longitude) > 180) return null;
  const mode = url.searchParams.get("mode") ?? "driving";
  if (mode !== "driving" && mode !== "walking") return null;
  const lang = url.searchParams.get("lang");
  if (lang !== null && !isLocale(lang)) return null;
  return { from, mode, language: lang ?? negotiateLocale(acceptLanguage) };
}

/** Google's answer as the app needs it, or null when it holds no usable route. */
export function readGoogleRoute(value: unknown): GoogleRoute | null {
  const route = (value as { routes?: unknown[] } | null)?.routes?.[0] as
    | {
        distanceMeters?: unknown;
        duration?: unknown;
        polyline?: { geoJsonLinestring?: { coordinates?: unknown } };
        legs?: { steps?: unknown }[];
      }
    | undefined;
  if (!route) return null;
  const coordinates = route.polyline?.geoJsonLinestring?.coordinates;
  const points = (Array.isArray(coordinates) ? coordinates : []).flatMap((entry) => {
    const [lng, lat] = Array.isArray(entry) ? entry : [];
    return typeof lat === "number" && typeof lng === "number"
      ? [{ latitude: lat, longitude: lng }]
      : [];
  });
  if (points.length < 2) return null;
  const steps: RouteStep[] = [];
  for (const leg of Array.isArray(route.legs) ? route.legs : []) {
    for (const entry of Array.isArray(leg?.steps) ? leg.steps : []) {
      const step = entry as {
        distanceMeters?: unknown;
        navigationInstruction?: { instructions?: unknown; maneuver?: unknown };
      };
      const text = step.navigationInstruction?.instructions;
      const instruction = typeof text === "string" ? text.replace(/\s*\n+\s*/g, ". ").trim() : "";
      if (!instruction) continue;
      const maneuver = step.navigationInstruction?.maneuver;
      steps.push({
        instruction,
        maneuver: typeof maneuver === "string" ? maneuver : "",
        metres: typeof step.distanceMeters === "number" ? step.distanceMeters : 0,
      });
    }
  }
  const seconds = Number.parseFloat(typeof route.duration === "string" ? route.duration : "");
  return {
    metres: typeof route.distanceMeters === "number" ? route.distanceMeters : 0,
    seconds: Number.isFinite(seconds) ? Math.max(0, seconds) : 0,
    points,
    steps,
  };
}

export type BusinessRouteOptions = {
  key: () => string | null;
  baseURL: () => string | null;
  /** The published business's place; throws DirectoryAccessError when there is none to read. */
  place: (id: string) => Promise<{ latitude: number | null; longitude: number | null }>;
  /** Counts one Google request for this visitor; retryAfter when the window is full. */
  limit: (request: Request) => Promise<{ allowed: true } | { allowed: false; retryAfter: number }>;
  fetch?: typeof fetch;
  now?: () => number;
};

/**
 * GET /api/directory/businesses/{id}/route?from=lat,lng&mode=driving|walking[&lang=bs]
 * → { route: { mode, metres, seconds, minutes, arrivesAt, points, steps } }
 */
export function createBusinessRouteHandler(options: BusinessRouteOptions) {
  const ask = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  return async (request: Request, id: string): Promise<Response> => {
    try {
      if (request.method !== "GET") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      if (!/^[A-Za-z0-9-]{1,128}$/.test(id)) return reply({ code: "BUSINESS_NOT_FOUND" }, 404);
      const asked = readRouteQuery(new URL(request.url), request.headers.get("accept-language"));
      if (!asked) return reply({ code: "INVALID_ROUTE_INPUT" }, 400);
      const key = options.key();
      if (!key) return reply({ code: "ROUTE_UNAVAILABLE" }, 503);
      const place = await options.place(id);
      if (place.latitude === null || place.longitude === null)
        return reply({ code: "BUSINESS_HAS_NO_LOCATION" }, 422);
      const { from, mode, language } = asked;
      const cacheKey = `${id}:${mode}:${language}:${from.latitude},${from.longitude}`;
      const cached = cache.get(cacheKey);
      let route = cached && now() - cached.at < cacheMs ? cached.route : null;
      if (!route) {
        const decision = await options.limit(request);
        if (!decision.allowed)
          return reply({ code: "TOO_MANY_ROUTES", retryAfterSeconds: decision.retryAfter }, 429);
        const base = options.baseURL();
        let answer: Response;
        try {
          answer = await ask(routesUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Goog-Api-Key": key,
              "X-Goog-FieldMask": fieldMask,
              // The key is restricted to this site's pages; the server asks on the site's behalf.
              ...(base ? { Referer: `${new URL(base).origin}/` } : {}),
            },
            body: JSON.stringify({
              origin: { location: { latLng: from } },
              destination: {
                location: { latLng: { latitude: place.latitude, longitude: place.longitude } },
              },
              travelMode: mode === "walking" ? "WALK" : "DRIVE",
              polylineQuality: "HIGH_QUALITY",
              polylineEncoding: "GEO_JSON_LINESTRING",
              languageCode: language,
              units: "METRIC",
            }),
            signal: AbortSignal.timeout(8000),
          });
        } catch {
          return reply({ code: "ROUTE_UNAVAILABLE" }, 503);
        }
        if (!answer.ok) {
          // The status only: never the key, never the places.
          console.error(`Google Routes refused a route: ${answer.status}`);
          return reply({ code: "ROUTE_UNAVAILABLE" }, 503);
        }
        route = readGoogleRoute(await answer.json().catch(() => null));
        if (!route) return reply({ code: "NO_ROUTE" }, 422);
        if (cache.size >= cacheMax) cache.delete(cache.keys().next().value as string);
        cache.set(cacheKey, { at: now(), route });
      }
      return reply({
        route: {
          mode,
          ...route,
          minutes: Math.max(1, Math.round(route.seconds / 60)),
          arrivesAt: new Date(now() + route.seconds * 1000).toISOString(),
        },
      });
    } catch (error) {
      if (error instanceof DirectoryAccessError) return reply({ code: error.code }, error.status);
      return reply({ code: "ROUTE_UNAVAILABLE" }, 503);
    }
  };
}

/** For tests: start with an empty cache. */
export function clearRouteCache() {
  cache.clear();
}

export const handleBusinessRouteRequest = createBusinessRouteHandler({
  key: () => readGoogleMapsKey(process.env.GOOGLE_MAPS_API_KEY),
  baseURL: () => readAuthConfiguration()?.baseURL ?? null,
  place: async (id) => {
    const service = getPublicDirectoryService();
    if (!service) throw new DirectoryAccessError(503, "DIRECTORY_UNAVAILABLE");
    return service.readPublic(id);
  },
  limit: async (request) => {
    const configuration = readAuthConfiguration();
    const pool = getAuthDatabasePool();
    const auth = getAuthService();
    if (!configuration || !pool) return { allowed: true };
    const session = auth ? await auth.api.getSession({ headers: request.headers }) : null;
    if (session?.user?.id)
      return countAttempt(pool, `route:${session.user.id}`, routeLimits.person);
    const [header] = authIpAddressHeaders(configuration.ingress);
    const ip = header ? request.headers.get(header) : null;
    if (!ip) return countAttempt(pool, "route:guests", routeLimits.guests);
    const visitor = createHmac("sha256", configuration.secret).update(ip).digest("hex");
    return countAttempt(pool, `route:ip:${visitor}`, routeLimits.person);
  },
});
