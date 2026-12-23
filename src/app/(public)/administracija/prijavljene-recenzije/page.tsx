import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { ReviewReports } from "../../../../components/reviews/ReviewReports";
import { reviewReportsPath } from "../../../../lib/admin-navigation";
import { readAdministrationPage } from "../../../../server/moderation/pages";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Prijavljene recenzije" };

/** Recenzije, screen 4: reviews the owners reported as false. The administration only. */
export default async function ReviewReportsPage() {
  await requireOpen();
  const read = await readAdministrationPage(reviewReportsPath, ({ reviewReports }, headers) =>
    reviewReports.list(headers, "open", 0),
  );
  if (!read.value) return <AdminUnavailable />;
  return <ReviewReports initial={read.value} />;
}
