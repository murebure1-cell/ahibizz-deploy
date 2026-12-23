import { createHmac } from "node:crypto";
import { countAttempt } from "../../../server/auth/attempt-limit";
import { readAuthConfiguration } from "../../../server/auth/config";
import { authIpAddressHeaders } from "../../../server/auth/ingress";
import { getAuthDatabasePool, getAuthService } from "../../../server/auth/service";
import { administrationWhileClosed } from "../../../server/closed-api";
import { readFlatJson } from "../../../server/flat-json";
import {
  type BusinessPart,
  businessParts,
  recordPart,
  recordTouch,
  recordView,
  type TouchKind,
  touchKinds,
  type ViewSource,
  viewSources,
  viewTarget,
} from "../../../server/views";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * One page view: { "kind": "person" | "business", "id": "…", "source"?: "search" | "reels" | … }, or a tap
 * on a business: { "kind": "touch", "id": "…", "touch": "call" | "message" | "map" | "web" }, or an
 * open of its part: { "kind": "part", "id": "…", "part": "menu" | "gallery" | … }.
 * Answers 204 either way.
 */
async function handlePost(request: Request) {
  const configuration = readAuthConfiguration(),
    pool = getAuthDatabasePool(),
    auth = getAuthService();
  if (!configuration || !pool) return reply(503);
  if (request.headers.get("origin") !== new URL(configuration.baseURL).origin) return reply(403);
  if (
    request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
    "application/json"
  )
    return reply(415);
  let target: ReturnType<typeof viewTarget> = null;
  let touch: TouchKind | null = null;
  let part: BusinessPart | null = null;
  let source: ViewSource = "other";
  try {
    // Read in capped pieces: a large body is refused before it is held whole.
    const refuse = (): never => {
      throw new Error("invalid view");
    };
    const body = (await readFlatJson(request, refuse, refuse)) as {
      kind?: unknown;
      id?: unknown;
      touch?: unknown;
      part?: unknown;
      source?: unknown;
    };
    if (body?.kind === "touch") {
      target = viewTarget("business", body.id);
      if (!touchKinds.includes(body.touch as TouchKind)) return reply(400);
      touch = body.touch as TouchKind;
    } else if (body?.kind === "part") {
      target = viewTarget("business", body.id);
      if (!businessParts.includes(body.part as BusinessPart)) return reply(400);
      part = body.part as BusinessPart;
    } else {
      target = viewTarget(body?.kind, body?.id);
      if (body?.source !== undefined) {
        if (!viewSources.includes(body.source as ViewSource)) return reply(400);
        source = body.source as ViewSource;
      }
    }
  } catch {
    return reply(400);
  }
  if (!target) return reply(400);
  try {
    // With a trusted client IP one visitor counts once per half hour for each page or tap, so a
    // script cannot inflate the numbers. The key holds a keyed digest, never the IP itself.
    const [header] = authIpAddressHeaders(configuration.ingress);
    const ip = header ? request.headers.get(header) : null;
    if (ip) {
      const visitor = createHmac("sha256", configuration.secret).update(ip).digest("hex");
      const key = `ahibizz-view:${visitor}:${target.kind}:${target.id}:${touch ?? part ?? "view"}`;
      if (!(await countAttempt(pool, key, { windowSeconds: 30 * 60, max: 1 })).allowed)
        return reply(204);
    }
    const session = auth ? await auth.api.getSession({ headers: request.headers }) : null;
    if (touch) await recordTouch(pool, target.id, touch, session?.user?.id ?? null);
    else if (part) await recordPart(pool, target.id, part, session?.user?.id ?? null);
    else await recordView(pool, target, session?.user?.id ?? null, source);
  } catch {
    // A view that cannot be counted is not worth an error on the visitor's page.
  }
  return reply(204);
}

// While the app is closed only the administration reaches this (server/closed-api.ts).
export const POST = administrationWhileClosed(handlePost);
