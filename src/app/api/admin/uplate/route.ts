import { readPaymentView } from "../../../../lib/admin-payments";
import { adminRead } from "../../../../server/admin/http";
import { readPayments } from "../../../../server/admin/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("payments", (client, { url }) =>
  readPayments(client, readPaymentView(url.searchParams)),
);
