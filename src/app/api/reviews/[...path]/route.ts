import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleReviewsRequest } from "../../../../server/reviews-http";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleReviewsRequest);
export const PUT = administrationWhileClosed(guardedContribution(handleReviewsRequest));
export const POST = administrationWhileClosed(handleReviewsRequest);
export const DELETE = administrationWhileClosed(handleReviewsRequest);

import { guardedContribution } from "../../../../server/community-rules";
