import { handleBusinessRouteRequest } from "../../../../../../server/business-route";
import { administrationWhileClosed } from "../../../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(
  async (request: Request, { params }: { params: Promise<{ id: string }> }) =>
    handleBusinessRouteRequest(request, (await params).id),
);
