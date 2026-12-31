import type { NextConfig } from "next";

export function createNextConfig(distribution: string): NextConfig {
  if (distribution !== "web" && distribution !== "google-play") {
    throw new Error("AHIBIZZ_DISTRIBUTION must be web or google-play.");
  }

  return {
    env: { NEXT_PUBLIC_AHIBIZZ_DISTRIBUTION: distribution },
    async rewrites() {
      // Purchase routes, the two pages beside the web landing page and AHI Investment with its
      // form and the app's own screen that leads to it (owner, 2026-11-29).
      const webOnlyRoutes = [
        "/naplata",
        "/podrzi",
        "/api/checkout",
        "/ekosistem",
        "/zajednica",
        "/investment",
        "/api/investment",
        "/ahi-investment",
        // "Oglašavanje na AhiBizzu" sells Sponzorisano, bought with Ahi credits on the web only.
        "/oglasavanje",
      ];
      return {
        beforeFiles:
          distribution === "google-play"
            ? webOnlyRoutes.map((path) => ({
                source: `${path}/:path*`,
                destination: "/store-unavailable",
              }))
            : [],
        afterFiles: [],
        fallback: [],
      };
    },
    // Content editing moved out of administration on 2026-11-25; old addresses keep working.
    async redirects() {
      return [
        { source: "/administracija/blog", destination: "/sadrzaj/clanci", permanent: false },
        { source: "/administracija/izgled", destination: "/sadrzaj/izgled", permanent: false },
        {
          source: "/administracija/izgled/pregled",
          destination: "/sadrzaj/izgled/pregled",
          permanent: false,
        },
        {
          source: "/administracija",
          has: [{ type: "query", key: "odjeljak", value: "kategorije" }],
          destination: "/sadrzaj/kategorije",
          permanent: false,
        },
      ];
    },
    output: "standalone",
    // Reuse a page visited in the last 30 seconds on Back or a repeat tap instead of waiting for
    // the server again. Sign-in and sign-out reload the whole page, which clears this cache.
    experimental: { staleTimes: { dynamic: 30, static: 180 } },
    serverExternalPackages: ["nodemailer", "imapflow"],
    poweredByHeader: false,
    async headers() {
      return [
        {
          source: "/sw.js",
          headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
        },
        {
          // Self-hosted typeface files never change under the same name.
          source: "/fonts/:file*",
          headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
        },
        {
          // The 3D model of the headquarters on /zajednica (about 6 MB) and its posters: kept a
          // week, not forever, because the owner may replace the model under the same name.
          source: "/3d/:file*",
          headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
        },
        {
          // Pictures the app ships: a day fresh, a week served while it checks. Not immutable,
          // because a new picture may take an old name.
          source: "/:dir(preview|images)/:file*",
          headers: [
            { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
          ],
        },
        {
          source: "/app.webmanifest",
          headers: [{ key: "Cache-Control", value: "no-cache, must-revalidate" }],
        },
        {
          source: "/:path*",
          headers: [
            { key: "X-Content-Type-Options", value: "nosniff" },
            { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
            { key: "X-Frame-Options", value: "DENY" },
            { key: "Permissions-Policy", value: "camera=(), microphone=(self)" },
            // Browsers ignore this header over plain HTTP, so local development is unaffected.
            // No includeSubDomains or preload: other services may share the final domain.
            { key: "Strict-Transport-Security", value: "max-age=31536000" },
          ],
        },
        {
          // No framing, no <base>, no plugins. On a page src/proxy.ts sends the whole policy in
          // place of this one (server/page-policy.ts); this stays for the files it does not see.
          // Not on /api: pictures and files there send their own stricter sandbox policy, which
          // a header from here would replace.
          source: "/:path((?!api/).*)",
          headers: [
            {
              key: "Content-Security-Policy",
              value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
            },
          ],
        },
        {
          // The landing editor's preview of the draft, framed by the editor on the same site.
          source: "/pregled-naslovne",
          headers: [
            { key: "X-Frame-Options", value: "SAMEORIGIN" },
            { key: "Cache-Control", value: "private, no-store" },
          ],
        },
        {
          source: "/sadrzaj/izgled/pregled",
          headers: [
            { key: "X-Frame-Options", value: "SAMEORIGIN" },
            { key: "Cache-Control", value: "private, no-store" },
          ],
        },
      ];
    },
  };
}

export default createNextConfig(process.env.AHIBIZZ_DISTRIBUTION ?? "web");
