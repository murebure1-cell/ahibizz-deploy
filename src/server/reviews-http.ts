import { openingState } from "../lib/opening";
import {
  type ReviewSort,
  readOwnReviewState,
  readReviewCommand,
  readReviewModerationPage,
  readReviewPage,
  reviewSorts,
} from "../lib/reviews";
import { readAuthConfiguration } from "./auth";
import { AccountAccessError } from "./auth/accounts";
import { authIpAddressHeaders } from "./auth/ingress";
import { getAuthDatabasePool } from "./auth/service";
import { getModerationServices } from "./moderation";
import { ModerationError } from "./moderation/validation";
import { readModerationImage } from "./moderation-http";
import { getReviewsService, ReviewsAccessError, type ReviewsService } from "./reviews";
import { createGuestReviews, type GuestReviews } from "./reviews/guest";
import type { ReviewReports } from "./reviews/reports";
import { commandInput } from "./reviews/validation";

const reviewId = "([a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})";
type GuestService = Pick<GuestReviews, "submit" | "proof" | "confirm">;
type AdminProofService = Pick<ReviewsService, "proofImage" | "decideProof" | "deleteGuest">;
type OwnerReports = Pick<ReviewReports, "report" | "putImage" | "own">;

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}
function invalid(): never {
  throw new ReviewsAccessError(400, "INVALID_REVIEW_INPUT");
}
function duplicateKeys(text: string) {
  const seen = new Set<string>();
  let depth = 0,
    keyExpected = false;
  for (let index = 0; index < text.length; index++) {
    const c = text[index];
    if (c === '"') {
      const start = index;
      while (++index < text.length) {
        if (text[index] === "\\") index++;
        else if (text[index] === '"') break;
      }
      if (depth === 1 && keyExpected) {
        const key = JSON.parse(text.slice(start, index + 1)) as string;
        if (seen.has(key)) return true;
        seen.add(key);
        keyExpected = false;
      }
    } else if (c === "{" || c === "[") {
      depth++;
      if (depth === 1) keyExpected = true;
    } else if (c === "}" || c === "]") depth--;
    else if (c === "," && depth === 1) keyExpected = true;
  }
  return false;
}
async function input(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) invalid();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 12288) {
        await reader.cancel();
        throw new ReviewsAccessError(413, "REQUEST_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const value: unknown = JSON.parse(text);
    if (duplicateKeys(text)) invalid();
    return value;
  } catch (error) {
    if (error instanceof ReviewsAccessError) throw error;
    invalid();
  }
}
function sameOrigin(request: Request, baseURL: string) {
  if (request.headers.get("origin") !== new URL(baseURL).origin)
    throw new ReviewsAccessError(403, "INVALID_ORIGIN");
}
function jsonType(request: Request) {
  if (
    request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
    "application/json"
  )
    throw new ReviewsAccessError(415, "INVALID_CONTENT_TYPE");
}
function proofImage(bytes: Buffer | Uint8Array, mime: string) {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": mime,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
export function createReviewsHttpHandler({
  service,
  baseURL,
  guest = null,
  closed = () => false,
  sender = () => null,
  reports = null,
}: {
  service: ReviewsService;
  /** The owner's reports of reviews on his business (spec section 5.8). */
  reports?: OwnerReports | null;
  baseURL: string;
  /** Reviews of guests without an account; refused while the app is closed. */
  guest?: GuestService | null;
  closed?: () => boolean;
  /** The client as the trusted ingress guard names it, for the guests' attempt counters. */
  sender?: (request: Request) => string | null;
}) {
  return async (request: Request): Promise<Response> => {
    try {
      if (request.url.length > 8192) invalid();
      const url = new URL(request.url);
      // A guest's review, its proof and its confirmation (migration 0072).
      if (url.pathname === "/api/reviews/guest/confirm") {
        if (request.method !== "POST") return reply({ code: "NOT_FOUND" }, 404);
        if (url.search) invalid();
        if (closed()) return reply({ code: "APP_CLOSED" }, 503);
        if (!guest) return reply({ code: "REVIEWS_UNAVAILABLE" }, 503);
        sameOrigin(request, baseURL);
        jsonType(request);
        return reply(await guest.confirm(await input(request), sender(request)));
      }
      if (url.pathname === "/api/reviews/proof") {
        if (request.method !== "PUT") return reply({ code: "NOT_FOUND" }, 404);
        sameOrigin(request, baseURL);
        const uploadToken = request.headers.get("X-AhiBizz-Upload-Token");
        if (uploadToken !== null) {
          if (url.search) invalid();
          if (closed()) return reply({ code: "APP_CLOSED" }, 503);
          if (!guest) return reply({ code: "REVIEWS_UNAVAILABLE" }, 503);
          return reply(await guest.proof(uploadToken, await readModerationImage(request)));
        }
        const keys = [...url.searchParams.keys()];
        const target = url.searchParams.get("review") ?? "";
        if (
          keys.length !== 1 ||
          keys[0] !== "review" ||
          !new RegExp(`^${reviewId}$`, "i").test(target)
        )
          invalid();
        if (typeof service.memberProof !== "function")
          return reply({ code: "REVIEWS_UNAVAILABLE" }, 503);
        await service.authenticate(request.headers);
        return reply(
          await service.memberProof(request.headers, target, await readModerationImage(request)),
        );
      }
      // Photos on a member's own review (migration 0118): three slots, public with the review.
      if (url.pathname === "/api/reviews/photos") {
        if (request.method !== "PUT" && request.method !== "DELETE")
          return reply({ code: "NOT_FOUND" }, 404);
        sameOrigin(request, baseURL);
        const target = url.searchParams.get("review") ?? "",
          slot = url.searchParams.get("slot") ?? "";
        if (
          [...url.searchParams.keys()].sort().join() !== "review,slot" ||
          !new RegExp(`^${reviewId}$`, "i").test(target) ||
          !/^[1-3]$/.test(slot)
        )
          invalid();
        if (typeof service.memberPhoto !== "function")
          return reply({ code: "REVIEWS_UNAVAILABLE" }, 503);
        await service.authenticate(request.headers);
        return reply(
          await service.memberPhoto(
            request.headers,
            target,
            Number(slot),
            request.method === "PUT" ? await readModerationImage(request) : null,
          ),
        );
      }
      const photo = new RegExp(`^/api/reviews/photos/${reviewId}/([1-3])$`, "i").exec(url.pathname);
      if (photo) {
        if (request.method !== "GET") return reply({ code: "NOT_FOUND" }, 404);
        const keys = [...url.searchParams.keys()],
          v = url.searchParams.get("v");
        if (keys.length > 1 || (keys.length === 1 && !/^[1-9]\d{0,9}$/.test(v ?? ""))) invalid();
        const found = await service.photo(photo[1] as string, Number(photo[2]));
        // One address, one picture: an old version is gone, not answered with the new bytes.
        if (v !== null && Number(v) !== found.version)
          return reply({ code: "PHOTO_NOT_FOUND" }, 404);
        return new Response(new Uint8Array(found.bytes), {
          headers: {
            "Cache-Control": v === null ? "no-store" : "public, max-age=86400",
            "Content-Type": "image/webp",
            "X-Content-Type-Options": "nosniff",
            "Cross-Origin-Resource-Policy": "same-origin",
            "Content-Security-Policy": "default-src 'none'; sandbox",
          },
        });
      }
      const guestReview = new RegExp(`^/api/reviews/businesses/${reviewId}/guest$`, "i").exec(
        url.pathname,
      );
      if (guestReview) {
        if (request.method !== "POST") return reply({ code: "NOT_FOUND" }, 404);
        if (url.search) invalid();
        if (closed()) return reply({ code: "APP_CLOSED" }, 503);
        if (!guest) return reply({ code: "REVIEWS_UNAVAILABLE" }, 503);
        sameOrigin(request, baseURL);
        jsonType(request);
        const result = await guest.submit(
          (guestReview[1] as string).toLowerCase(),
          await input(request),
          sender(request),
        );
        if (!result.sent)
          return Response.json(
            { code: result.bound === "everyone" ? "REVIEWS_FULL" : "RATE_LIMITED" },
            {
              status: 429,
              headers: {
                "Cache-Control": "no-store",
                Pragma: "no-cache",
                "Retry-After": String(result.retryAfter),
              },
            },
          );
        return reply({ sent: true, uploadToken: result.uploadToken });
      }
      // The owner of a business reports a review as false, adds its attachment, reads his reports.
      const ownerReport = new RegExp(`^/api/reviews/${reviewId}/report$`, "i").exec(url.pathname);
      const reportImage = new RegExp(`^/api/reviews/reports/${reviewId}/image$`, "i").exec(
        url.pathname,
      );
      const ownReports = new RegExp(`^/api/reviews/businesses/${reviewId}/reports/own$`, "i").exec(
        url.pathname,
      );
      if (ownerReport || reportImage || ownReports) {
        if (url.search) invalid();
        if (!reports) return reply({ code: "REVIEWS_UNAVAILABLE" }, 503);
        if (ownReports) {
          if (request.method !== "GET") return reply({ code: "NOT_FOUND" }, 404);
          return reply(await reports.own(request.headers, ownReports[1]));
        }
        if (ownerReport && request.method !== "POST") return reply({ code: "NOT_FOUND" }, 404);
        if (reportImage && request.method !== "PUT") return reply({ code: "NOT_FOUND" }, 404);
        sameOrigin(request, baseURL);
        if (ownerReport) {
          jsonType(request);
          return reply(await reports.report(request.headers, ownerReport[1], await input(request)));
        }
        return reply(
          await reports.putImage(
            request.headers,
            (reportImage as RegExpExecArray)[1],
            await readModerationImage(request),
          ),
        );
      }
      const adminProof = new RegExp(`^/api/reviews/admin/${reviewId}/(proof|guest)$`, "i").exec(
        url.pathname,
      );
      if (adminProof) {
        if (url.search) invalid();
        const id = adminProof[1] as string;
        const admin: Partial<AdminProofService> = service;
        if (!admin.proofImage || !admin.decideProof || !admin.deleteGuest)
          return reply({ code: "REVIEWS_UNAVAILABLE" }, 503);
        if (adminProof[2] === "proof" && request.method === "GET") {
          const found = await admin.proofImage(request.headers, id);
          return proofImage(found.bytes, found.mime);
        }
        const write =
          adminProof[2] === "proof" ? request.method === "POST" : request.method === "DELETE";
        if (!write) return reply({ code: "NOT_FOUND" }, 404);
        sameOrigin(request, baseURL);
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(request.headers.get("X-AhiBizz-Account-ID") ?? ""))
          return reply({ code: "ACCOUNT_IDENTITY_CHANGED" }, 401);
        if (adminProof[2] === "guest") return reply(await admin.deleteGuest(request.headers, id));
        jsonType(request);
        const body = await input(request);
        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body) ||
          Object.keys(body).join() !== "accepted" ||
          typeof (body as { accepted: unknown }).accepted !== "boolean"
        )
          invalid();
        return reply(
          await admin.decideProof(request.headers, id, (body as { accepted: boolean }).accepted),
        );
      }
      if (url.pathname === "/api/reviews/admin" && request.method === "GET") {
        let page = 1;
        for (const [key, value] of url.searchParams) {
          if (
            key !== "page" ||
            url.searchParams.getAll(key).length !== 1 ||
            !/^[1-9]\d{0,3}$/.test(value) ||
            Number(value) > 1000
          )
            invalid();
          page = Number(value);
        }
        return reply(readReviewModerationPage(await service.moderationList(request.headers, page)));
      }
      const match =
        /^\/api\/reviews\/businesses\/([a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})(?:\/(own|withdraw))?$/i.exec(
          url.pathname,
        );
      const admin =
        /^\/api\/reviews\/admin\/([a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\/moderate$/i.exec(
          url.pathname,
        );
      if (!match && !admin) return reply({ code: "NOT_FOUND" }, 404);
      if (request.method === "GET" && match) {
        if (match[2] === "own") {
          if (url.search) invalid();
          try {
            return reply(
              readOwnReviewState(await service.own(request.headers, match[1] as string)),
            );
          } catch (error) {
            // A guest reading a public profile is expected; answer without an error status.
            if (
              (error instanceof ReviewsAccessError || error instanceof AccountAccessError) &&
              error.status === 401 &&
              error.code === "AUTHENTICATION_REQUIRED"
            )
              return reply({ anonymous: true });
            throw error;
          }
        }
        if (match[2]) return reply({ code: "NOT_FOUND" }, 404);
        let page = 1,
          sort: ReviewSort = "newest";
        for (const [key, value] of url.searchParams) {
          if (url.searchParams.getAll(key).length !== 1) invalid();
          if (key === "sort" && (reviewSorts as readonly string[]).includes(value))
            sort = value as ReviewSort;
          else if (key === "page" && /^[1-9]\d{0,3}$/.test(value) && Number(value) <= 1000)
            page = Number(value);
          else invalid();
        }
        return reply(readReviewPage(await service.list(match[1] as string, page, sort)));
      }
      const action =
        admin && request.method === "POST"
          ? "moderate"
          : match?.[2] === "own" && request.method === "PUT"
            ? "save"
            : match?.[2] === "withdraw" && request.method === "POST"
              ? "withdraw"
              : null;
      if (!action) return reply({ code: "NOT_FOUND" }, 404);
      if (url.search) invalid();
      if (request.headers.get("origin") !== new URL(baseURL).origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      await service.authenticate(request.headers);
      if (
        request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const body = commandInput(await input(request), action);
      const id = (admin?.[1] ?? match?.[1]) as string;
      const result = readReviewCommand(await service[action](request.headers, id, body));
      return reply(result);
    } catch (error) {
      if (error instanceof ModerationError)
        return reply({ ...error.details, code: error.code }, error.status);
      if (error instanceof ReviewsAccessError || error instanceof AccountAccessError)
        return reply({ code: error.code }, error.status);
      return reply({ code: "REVIEWS_UNAVAILABLE" }, 503);
    }
  };
}
let guests: GuestReviews | undefined;
function guestReviews(secret: string): GuestReviews | null {
  if (guests) return guests;
  const pool = getAuthDatabasePool();
  if (!pool) return null;
  guests = createGuestReviews(pool, { secret });
  return guests;
}
export async function handleReviewsRequest(request: Request) {
  try {
    const configuration = readAuthConfiguration(),
      service = getReviewsService();
    if (!configuration || !service) return reply({ code: "REVIEWS_UNAVAILABLE" }, 503);
    return createReviewsHttpHandler({
      service,
      baseURL: configuration.baseURL,
      guest: guestReviews(configuration.secret),
      reports: getModerationServices()?.reviewReports ?? null,
      closed: () => openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed,
      sender: (incoming) => {
        const [header] = authIpAddressHeaders(configuration.ingress);
        return header ? incoming.headers.get(header) : null;
      },
    })(request);
  } catch {
    return reply({ code: "REVIEWS_UNAVAILABLE" }, 503);
  }
}
