import sharp from "sharp";
import {
  type BusinessMediaKind,
  readBusinessMediaManifest,
  readBusinessMediaReceipt,
  readPublicBusinessMediaManifest,
} from "../lib/business-media";
import { readAuthConfiguration } from "./auth";
import { AccountAccessError } from "./auth/accounts";
import {
  BusinessMediaAccessError,
  type BusinessMediaService,
  getBusinessMediaService,
} from "./business-media";
import { readBytes } from "./flat-json";

const noCache = { "Cache-Control": "no-store", Pragma: "no-cache" };
// A public image address carries its version, so the bytes behind one address never change.
// Only a published business's pictures reach this (readPublicImage); a draft's stay no-store.
// A day, so a photo the owner removes or unpublishes leaves shared caches soon.
const publicImageCache = { "Cache-Control": "public, max-age=86400" };
/** Smaller copies already made, newest last, at most this many bytes in all. */
const resizedLimit = 48 * 1024 * 1024;
const resized = new Map<string, Buffer>();
let resizedBytes = 0;
/**
 * A smaller copy of a public picture, made once per address. The visibility check above it runs
 * on every request, so a picture taken down is not served from here either.
 */
export async function resizedPublicImage(key: string, make: () => Promise<Buffer>) {
  const kept = resized.get(key);
  if (kept) {
    resized.delete(key);
    resized.set(key, kept);
    return kept;
  }
  const bytes = await make();
  if (bytes.byteLength > resizedLimit) return bytes;
  resized.set(key, bytes);
  resizedBytes += bytes.byteLength;
  for (const [oldest, value] of resized) {
    if (resizedBytes <= resizedLimit) break;
    resized.delete(oldest);
    resizedBytes -= value.byteLength;
  }
  return bytes;
}
/**
 * A cover that is a logo on one plain colour gets more of that colour above and below, up to 3:2.
 * Every card crops a cover to its own shape: a wide one crops just the added colour, a card's
 * narrower one no longer cuts the logo's sides. A photograph has no plain edge and stays as it is.
 */
export async function wholeLogo(bytes: Uint8Array): Promise<Uint8Array> {
  const { width = 0, height = 0 } = await sharp(bytes).metadata();
  const missing = Math.round(width / 1.5) - height;
  if (missing <= 0) return bytes;
  const [w, h] = [64, 24];
  const pixels = await sharp(bytes)
    .flatten({ background: "#fff" })
    .toColourspace("srgb")
    .resize(w, h, { fit: "fill" })
    .raw()
    .toBuffer();
  const [r = 0, g = 0, b = 0] = pixels;
  let plain = 0;
  let edge = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x > 1 && x < w - 2 && y > 1 && y < h - 2) continue;
      edge++;
      const at = (y * w + x) * 3;
      const off = [r, g, b].map((value, i) => Math.abs((pixels[at + i] ?? 0) - value));
      if (Math.max(...off) <= 16) plain++;
    }
  if (plain < edge * 0.98) return bytes;
  const top = Math.floor(missing / 2);
  return sharp(bytes)
    .flatten({ background: "#fff" })
    .extend({ top, bottom: missing - top, background: { r, g, b } })
    .png()
    .toBuffer();
}
const uuidPattern = "[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const resource = new RegExp(
  `^/api/business-media/(mine|public)/(${uuidPattern})(?:/(logo|cover|gallery)/([0-8]))?$`,
  "i",
);
const uuid = new RegExp(`^${uuidPattern}$`, "i");

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: noCache });
}
function invalid(): never {
  throw new BusinessMediaAccessError(400, "INVALID_BUSINESS_MEDIA_INPUT");
}
/** Smaller copies a page may ask for (w=…): a card's cover, a logo, a gallery thumbnail. */
export const businessImageWidths = [160, 480, 960] as const;
function imageVersion(url: URL, image: boolean): number | undefined {
  let version: number | undefined;
  for (const [key, value] of url.searchParams) {
    if (key === "w" && image && businessImageWidths.some((w) => String(w) === value)) continue;
    if (!image || key !== "v" || version !== undefined || !/^[1-9]\d{0,9}$/.test(value)) invalid();
    version = Number(value);
    if (version > 2147483647) invalid();
  }
  if (image && version === undefined) invalid();
  if (url.searchParams.getAll("w").length > 1) invalid();
  return version;
}
function writeVersion(request: Request): number {
  const match = /^"([1-9]\d{0,9})"$/.exec(request.headers.get("if-match") ?? "");
  if (!match) throw new BusinessMediaAccessError(400, "BUSINESS_VERSION_REQUIRED");
  const version = Number(match[1]);
  if (version > 2147483646) invalid();
  return version;
}
async function readImageBytes(request: Request) {
  const bytes = await readBytes(request, 4 * 1024 * 1024, () => {
    throw new BusinessMediaAccessError(413, "REQUEST_TOO_LARGE");
  });
  if (!bytes.length) invalid();
  return bytes;
}

export function createBusinessMediaHttpHandler({
  service,
  baseURL,
}: {
  service: BusinessMediaService;
  baseURL: string;
}) {
  return async (request: Request): Promise<Response> => {
    try {
      if (request.url.length > 8192) invalid();
      const url = new URL(request.url),
        match = resource.exec(url.pathname);
      if (!match) return reply({ code: "NOT_FOUND" }, 404);
      if (url.hash) invalid();
      const area = match[1]?.toLowerCase(),
        id = (match[2] as string).toLowerCase(),
        kind = match[3]?.toLowerCase() as BusinessMediaKind | undefined,
        slot = kind ? Number(match[4]) : undefined;
      if (kind && (kind === "gallery" ? slot === 0 : slot !== 0)) invalid();

      if (request.method === "GET") {
        const expectedMediaVersion = imageVersion(url, Boolean(kind));
        if (!kind) {
          return area === "mine"
            ? reply({
                manifest: readBusinessMediaManifest(await service.readOwn(request.headers, id)),
              })
            : reply({ manifest: readPublicBusinessMediaManifest(await service.readPublic(id)) });
        }
        const image =
          area === "mine"
            ? await service.readOwnImage(
                request.headers,
                id,
                kind,
                slot as number,
                expectedMediaVersion as number,
              )
            : await service.readPublicImage(
                id,
                kind,
                slot as number,
                expectedMediaVersion as number,
              );
        if (!image || image.version !== expectedMediaVersion)
          return reply({ code: "MEDIA_NOT_FOUND" }, 404);
        // A smaller copy when asked: the stored picture is up to 1600 px, a card shows 350.
        const width = Number(url.searchParams.get("w")) || null;
        const resize = async () =>
          sharp(kind === "cover" ? await wholeLogo(image.bytes) : image.bytes)
            .resize({ width: width as number, withoutEnlargement: true })
            .webp({ quality: 78 })
            .toBuffer();
        const bytes = !width
          ? image.bytes
          : area === "public"
            ? await resizedPublicImage(`${id}/${kind}/${slot}/${image.version}/${width}`, resize)
            : await resize();
        return new Response(new Uint8Array(bytes), {
          headers: {
            ...(area === "public" ? publicImageCache : noCache),
            "Content-Type": "image/webp",
            "X-Content-Type-Options": "nosniff",
            "Cross-Origin-Resource-Policy": "same-origin",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Content-Disposition": `inline; filename="business-${kind}-${slot}.webp"`,
          },
        });
      }

      if (area !== "mine" || !kind || !["PUT", "DELETE"].includes(request.method))
        return reply({ code: "NOT_FOUND" }, 404);
      if (url.searchParams.size) invalid();
      if (request.headers.get("origin") !== new URL(baseURL).origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      const expectedVersion = writeVersion(request),
        key = request.headers.get("idempotency-key") ?? "";
      if (!uuid.test(key)) invalid();

      // Recheck ownership/authority before touching an untrusted request stream.
      // The service repeats signed-session and version checks inside the write transaction.
      await service.readOwn(request.headers, id);
      if (request.method === "DELETE") {
        if (request.body) invalid();
        return reply({
          receipt: readBusinessMediaReceipt(
            await service.remove(
              request.headers,
              id,
              kind,
              slot as number,
              { expectedVersion },
              key.toLowerCase(),
            ),
          ),
        });
      }
      const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
      if (!type || !["image/jpeg", "image/png", "image/webp"].includes(type))
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const bytes = await readImageBytes(request);
      return reply({
        receipt: readBusinessMediaReceipt(
          await service.save(
            request.headers,
            id,
            kind,
            slot as number,
            { expectedVersion, bytes },
            key.toLowerCase(),
          ),
        ),
      });
    } catch (error) {
      if (error instanceof BusinessMediaAccessError || error instanceof AccountAccessError)
        return reply({ code: error.code }, error.status);
      return reply({ code: "BUSINESS_MEDIA_UNAVAILABLE" }, 503);
    }
  };
}

export async function handleBusinessMediaRequest(request: Request) {
  try {
    const configuration = readAuthConfiguration(),
      service = getBusinessMediaService();
    if (!configuration || !service) return reply({ code: "BUSINESS_MEDIA_UNAVAILABLE" }, 503);
    return createBusinessMediaHttpHandler({ service, baseURL: configuration.baseURL })(request);
  } catch {
    return reply({ code: "BUSINESS_MEDIA_UNAVAILABLE" }, 503);
  }
}
