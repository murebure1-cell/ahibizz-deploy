import { handleBookingRequest } from "../../../../server/booking-http";
import { administrationWhileClosed } from "../../../../server/closed-api";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleBookingRequest);
export const POST = administrationWhileClosed(handleBookingRequest);
export const PATCH = administrationWhileClosed(guardedContribution(handleBookingRequest));

import { guardedContribution } from "../../../../server/community-rules";
