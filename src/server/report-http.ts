import { createHmac } from "node:crypto";
import { placeOf, plainFault } from "../lib/system-watch";
import { countAttempt } from "./auth/attempt-limit";
import { readAuthConfiguration } from "./auth/config";
import { authIpAddressHeaders } from "./auth/ingress";
import { getAuthDatabasePool } from "./auth/service";
import { readFlatJson } from "./flat-json";
import { recordFault } from "./system-log";

const text = (value: unknown, pattern: RegExp) =>
  typeof value === "string" && pattern.test(value) ? value : null;

/**
 * A screen that broke in someone's browser or in the app: { "kind": "web" | "app", "place", "name",
 * "message", "version"? }. Open to a guest, because a screen breaks for a guest too. Nothing says
 * who sent it: no account, no IP, no address with an id, and the message only in plain words
 * (src/lib/system-watch.ts). Always 204: whoever reports can do nothing about an answer.
 */
export async function handleReport(request: Request): Promise<Response> {
  const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  try {
    const configuration = readAuthConfiguration(),
      pool = getAuthDatabasePool();
    if (
      !configuration ||
      !pool ||
      request.headers.get("origin") !== new URL(configuration.baseURL).origin
    )
      return done();
    const refuse = (): never => {
      throw new Error("invalid report");
    };
    const body = (await readFlatJson(request, refuse, refuse)) as Record<string, unknown> | null;
    const kind = body?.kind;
    if ((kind !== "web" && kind !== "app") || typeof body?.place !== "string") return done();
    // The key holds a keyed digest, never the IP itself.
    const [header] = authIpAddressHeaders(configuration.ingress);
    const ip = (header && request.headers.get(header)) || "unknown";
    const visitor = createHmac("sha256", configuration.secret).update(ip).digest("hex");
    const rule = { windowSeconds: 600, max: 10 };
    if (!(await countAttempt(pool, `ahibizz-report:${visitor}`, rule)).allowed) return done();
    const name = text(body.name, /^[A-Za-z]{1,40}$/) ?? "Error";
    const message = typeof body.message === "string" ? plainFault(body.message) : "";
    recordFault(
      kind,
      placeOf(body.place, kind === "app"),
      message ? `${name}: ${message}` : name,
      text(body.version, /^[\w.+-]{1,40}$/),
    );
  } catch {
    // A report that cannot be read or counted is not worth an error of its own.
  }
  return done();
}
