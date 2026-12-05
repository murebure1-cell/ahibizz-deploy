import { administrationWhileClosed } from "../../../../../server/closed-api";
import { handlePublicPersonBusinesses } from "../../../../../server/public-person-businesses-http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handleGet(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handlePublicPersonBusinesses(request, (await params).id);
}

// While the app is closed only the administration reaches this (server/closed-api.ts).
export const GET = administrationWhileClosed(handleGet);
