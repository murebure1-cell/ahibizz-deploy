import { handleBillingWebhook } from "../../../../server/billing/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Dodo's signed webhook: it stays reachable while the app is closed and answers 404 while
// billing is off (src/server/billing/config.ts).
export const POST = handleBillingWebhook;
