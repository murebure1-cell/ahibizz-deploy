import { readOfferView } from "../../../../lib/admin-content";
import { readOffers } from "../../../../server/admin/content";
import { adminRead } from "../../../../server/admin/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("offers", (client, { url }) =>
  readOffers(client, readOfferView(url.searchParams)),
);
