import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleReviewRepliesRequest } from "../../../../server/review-replies-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleReviewRepliesRequest);
export const POST = administrationWhileClosed(handleReviewRepliesRequest);
