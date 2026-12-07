import { AccountAccessError } from "../../../../../server/auth/accounts";
import { administrationWhileClosed } from "../../../../../server/closed-api";
import { getSocialPosts } from "../../../../../server/social-posts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A post's picture as a JPEG file, for the administration only (Objave za mreže). */
async function picture(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const jpeg = await getSocialPosts()?.picture(request.headers, id);
    if (jpeg)
      return new Response(new Uint8Array(jpeg), {
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Disposition": 'attachment; filename="ahibizz-objava.jpg"',
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Cross-Origin-Resource-Policy": "same-origin",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        },
      });
  } catch (error) {
    if (error instanceof AccountAccessError && error.status < 500)
      return Response.json(
        { code: error.code },
        { status: error.status, headers: { "Cache-Control": "no-store" } },
      );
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
