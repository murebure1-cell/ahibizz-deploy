import { AccountAccessError } from "../../../../../server/auth/accounts";
import { administrationWhileClosed } from "../../../../../server/closed-api";
import { readSponsoredBannerImage } from "../../../../../server/promotions/home-banner";
import { getSponsoredAdmin } from "../../../../../server/promotions/sponsored-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const shared = {
  "Content-Type": "image/webp",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Content-Disposition": 'inline; filename="banner.webp"',
};

/**
 * The picture of a banner bought with Ahi credits. Anyone gets one that stands on the home page
 * now; the administration also gets one that waits for its approval (`?pregled=1`), never from
 * a cache.
 */
async function picture(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const live = await readSponsoredBannerImage(id);
    if (live)
      return new Response(new Uint8Array(live), {
        headers: { ...shared, "Cache-Control": "public, max-age=300" },
      });
    if (new URL(request.url).searchParams.get("pregled") === "1") {
      const own = await getSponsoredAdmin()?.image(request.headers, id);
      if (own)
        return new Response(new Uint8Array(own), {
          headers: { ...shared, "Cache-Control": "private, no-store" },
        });
    }
  } catch (error) {
    if (!(error instanceof AccountAccessError) || error.status >= 500)
      return Response.json(
        { code: "UNAVAILABLE" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
  }
  return Response.json(
    { code: "MEDIA_NOT_FOUND" },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}
export const GET = administrationWhileClosed(picture);
