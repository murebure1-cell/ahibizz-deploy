import { readMailRecipient } from "../../../../../server/mailbox/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = readMailRecipient;
