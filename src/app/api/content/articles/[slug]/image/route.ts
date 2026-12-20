import { readArticleImage } from "../../../../../../server/content-hub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A published article's picture (migration 0126), as the article JSON names it in `image.src`. */
export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const image = await readArticleImage((await context.params).slug);
    if (image)
      return new Response(new Uint8Array(image.bytes), {
        headers: {
          "Content-Type": "image/webp",
          "X-Content-Type-Options": "nosniff",
          "Cross-Origin-Resource-Policy": "same-origin",
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "Content-Disposition": 'inline; filename="article.webp"',
          "Cache-Control": "public, max-age=300",
        },
      });
  } catch {
    return Response.json(
      { code: "CONTENT_UNAVAILABLE" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return Response.json(
    { code: "MEDIA_NOT_FOUND" },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}
