import { handleOpeningMailRequest } from "../../../../server/opening-mail-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = handleOpeningMailRequest;
export const POST = handleOpeningMailRequest;
