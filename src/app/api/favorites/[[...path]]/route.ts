import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleFavoritesRequest } from "../../../../server/favorites-http";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleFavoritesRequest);
export const PUT = administrationWhileClosed(handleFavoritesRequest);
