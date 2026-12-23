import { readPaymentView } from "../../../../../lib/admin-payments";
import { adminDownload } from "../../../../../server/admin/http";
import { paymentsCsv } from "../../../../../server/admin/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminDownload("uplate.csv", (client, { url }) =>
  paymentsCsv(client, readPaymentView(url.searchParams)),
);
