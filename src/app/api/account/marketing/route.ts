import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleSocialPostsRequest } from "../../../../server/social-posts-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleSocialPostsRequest);
export const POST = administrationWhileClosed(handleSocialPostsRequest);
