import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleSavedListsRequest } from "../../../../server/saved-lists";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleSavedListsRequest);
export const POST = administrationWhileClosed(handleSavedListsRequest);
export const PATCH = administrationWhileClosed(handleSavedListsRequest);
export const PUT = administrationWhileClosed(handleSavedListsRequest);
export const DELETE = administrationWhileClosed(handleSavedListsRequest);
