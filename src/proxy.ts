import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import { IS_PLAY_EDITION } from "./lib/distribution";
import { isAppPath, openBeforeOpening, openingPath, openingState, returnPath } from "./lib/opening";
import { configuredOrigin } from "./server/auth-availability";
import { pagePolicy } from "./server/page-policy";
import { sharedHome } from "./server/shared-home";

function freshPolicy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = pagePolicy(
    request.nextUrl.pathname,
    nonce,
    configuredOrigin(),
    process.env.NODE_ENV === "development",
  );
  return { nonce, policy };
}

/**
 * Every page gets its policy here, with a fresh nonce in its script rule. Next reads the rule from the request and puts
 * the nonce on its own scripts; the browser reads it from the response. This passes a request
 * header on, it never shows another page (see below).
 */
function pass(request: NextRequest) {
  const { policy } = freshPolicy(request);
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

/**
 * A guest's home is already drawn (server/shared-home.ts): it is sent from here with this
 * visitor's own nonce. This answers the request itself; it is no rewrite (see below).
 */
async function open(request: NextRequest) {
  const page = process.env.NODE_ENV === "production" ? await sharedHome(request) : null;
  if (!page) return pass(request);
  const { nonce, policy } = freshPolicy(request);
  return new NextResponse(page.parts.join(nonce), {
    headers: { ...page.headers, "Content-Security-Policy": policy },
  });
}

/**
 * While the app is closed (see lib/opening.ts) a visitor without a session is sent from every
 * page of the app to "Uskoro otvaramo". The landing page, the pages beside it, signing in and
 * joining stay open. The page is told where they were going, so signing in, or the opening
 * itself, takes them there.
 *
 * They are sent with an ordinary redirect, on purpose. Showing the page in place of the one asked
 * for (a rewrite) names the page by a full address, which Next must recognise as its own. Behind
 * the ingress guard it does not: the server listens on 127.0.0.1, Next writes that address as
 * "localhost", takes it for another server and tries to reach it over HTTPS. That answered every
 * guest with an error on 2026-11-26. A redirect leaves the server as a path, which is the same
 * behind any proxy.
 *
 * This is a curtain for guests, not the whole rule: it only looks whether a session cookie is
 * there and cannot tell whose it is. A request that carries one goes on to the page, where the
 * server reads the account and lets only the administration in (server/opening-gate.ts, called
 * from the layouts of the app's pages). Every private page and every interface keeps checking
 * the session itself, exactly as without the curtain. With the app open it lets everything
 * through. An address that is no page of the app at all (lib/opening.ts, isAppPath) is let
 * through as well, so it answers with the "not found" page and a real 404, never with
 * "Uskoro otvaramo".
 */
export async function proxy(request: NextRequest) {
  if (!openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed) return open(request);
  const { pathname, search, searchParams } = request.nextUrl;
  const front = {
    installedApp: searchParams.getAll("source").includes("pwa"),
    playEdition: IS_PLAY_EDITION,
  };
  // An address that is no page of the app passes too, to the "not found" page and its 404.
  if (openBeforeOpening(pathname, front) || !isAppPath(pathname) || getSessionCookie(request))
    return pass(request);
  const page = request.nextUrl.clone();
  page.pathname = openingPath;
  page.search = "";
  // Where the visitor was going; the front page needs no mention.
  const from = returnPath(`${pathname}${search}`);
  if (from) page.searchParams.set("od", from);
  // Never kept by a browser or a cache: the same address must lead on once the app is open.
  return NextResponse.redirect(page, {
    status: 307,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export const config = {
  // Pages only: never the interfaces under /api, the framework's own files, or a file with an
  // extension (icons, fonts, the manifest, the service worker).
  matcher: ["/((?!api/|_next/|[^?]*\\.[^/?]+$).*)"],
};
