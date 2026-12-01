import { AccountAccessError } from "../../../../../server/auth/accounts";
import { getHomeBannerStore, readHomeBannerImage } from "../../../../../server/home-banner";

export const dynamic = "force-dynamic";

const shared = {
  "Content-Type": "image/webp",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Content-Disposition": 'inline; filename="banner.webp"',
};

/**
 * The picture of the home's sponsored banner. Anyone gets the one that stands on the home page
 * now; the administration also gets the others, for its own preview, and never from a cache.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const live = await readHomeBannerImage(id);
    if (live)
      return new Response(new Uint8Array(live.bytes), {
        headers: { ...shared, "Cache-Control": "public, max-age=300" },
      });
    if (new URL(request.url).searchParams.get("pregled") === "1") {
      const own = await getHomeBannerStore()?.image(request.headers, id);
      if (own)
        return new Response(new Uint8Array(own.bytes), {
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
