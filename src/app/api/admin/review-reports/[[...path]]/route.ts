import { handleReviewReportsAdmin } from "../../../../../server/moderation-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = handleReviewReportsAdmin;
export const POST = handleReviewReportsAdmin;
