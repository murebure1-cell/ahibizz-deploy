import { randomUUID } from "node:crypto";
import { getSessionCookie } from "better-auth/cookies";
import type { NextRequest } from "next/server";
import { type Locale, localeCookie, resolveLocale } from "../lib/i18n/locales";
import { failedSharedReads, sharedPages, sharedReadFor } from "./shared-read";

/** A drawn page, cut where its nonce stood, so that every visitor's copy gets their own. */
export type DrawnPage = { parts: string[]; headers: Record<string, string>; whole: boolean };

/** Marks the server's own request for a page it is about to share; nobody outside knows the value. */
const drawingHeader = "x-ahibizz-drawing";
const drawing = randomUUID();

/**
 * Which shared page answers this request, or null when it must be drawn for the visitor: only a
 * guest's plain home, which depends on nothing but the language. A campaign's own parameters
 * (fbclid, utm_…) change nothing on it.
 *
 * Next hides from src/proxy.ts that a page is asked for as data (the RSC header), so only a
 * request that names HTML counts; the router never does.
 */
export function sharedHomeKey(request: NextRequest): { path: string; locale: Locale } | null {
  const { pathname, searchParams } = request.nextUrl;
  if (
    request.method !== "GET" ||
    (pathname !== "/" && pathname !== "/pocetna") ||
    searchParams.has("mjesto") ||
    searchParams.has("source") ||
    !request.headers.get("accept")?.includes("text/html") ||
    request.headers.get(drawingHeader) === drawing ||
    getSessionCookie(request)
  )
    return null;
  return {
    path: pathname,
    locale: resolveLocale(
      request.cookies.get(localeCookie)?.value,
      request.headers.get("accept-language"),
    ),
  };
}

/** Takes the nonce out of a finished page; null for anything that is not one to share. */
export async function drawnPage(response: Response): Promise<Omit<DrawnPage, "whole"> | null> {
  const nonce = /'nonce-([^']+)'/.exec(response.headers.get("content-security-policy") ?? "")?.[1];
  if (
    response.status !== 200 ||
    !nonce ||
    !response.headers.get("content-type")?.startsWith("text/html") ||
    response.headers.has("set-cookie")
  )
    return null;
  const headers: Record<string, string> = {};
  for (const name of ["content-type", "cache-control", "vary", "link"]) {
    const value = response.headers.get(name);
    if (value?.includes(nonce)) return null;
    if (value) headers[name] = value;
  }
  return { parts: (await response.text()).split(nonce), headers };
}

/** Asks this same server for the page, as a guest who reads that language. */
async function draw(path: string, locale: Locale): Promise<DrawnPage | null> {
  const failed = failedSharedReads();
  const page = await drawnPage(
    await fetch(`http://127.0.0.1:${process.env.PORT}${path}`, {
      headers: { accept: "text/html", "accept-language": locale, [drawingHeader]: drawing },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    }),
  );
  // Drawn while the database did not answer, it may miss businesses: not for the next visitor.
  return page && { ...page, whole: failedSharedReads() === failed };
}

/**
 * The home for guests, drawn once a minute for each language however many people open it, and
 * again at once when public data changes (shared-read.ts). Drawing it is the processor's largest
 * job. Null means: draw it for this visitor, as any other page.
 */
export async function sharedHome(
  request: NextRequest,
  drawIt: typeof draw = draw,
): Promise<DrawnPage | null> {
  const wanted = sharedHomeKey(request);
  if (!wanted) return null;
  const key = `${wanted.locale} ${wanted.path}`;
  const found = sharedPages.get(key);
  if (found && Date.now() - found.at < sharedReadFor) return found.page;
  const next = {
    at: Date.now(),
    page: drawIt(wanted.path, wanted.locale).catch(() => null),
  };
  sharedPages.set(key, next);
  const page = await next.page;
  if (!page?.whole && sharedPages.get(key) === next) sharedPages.delete(key);
  return page;
}
