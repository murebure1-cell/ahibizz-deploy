import { ModerationUnavailable } from "../../../../components/moderation/ModerationUnavailable";
import { ReviewReports } from "../../../../components/reviews/ReviewReports";
import { adminSectionPath, reviewReportsPath } from "../../../../lib/admin-navigation";
import { msg } from "../../../../lib/i18n/translate";
import { titled } from "../../../../server/i18n";
import { readAdministrationPage } from "../../../../server/moderation/pages";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Prijavljene recenzije");

/** Recenzije, screen 4: reviews the owners reported as false. The administration only. */
export default async function ReviewReportsPage() {
  await requireOpen();
  const read = await readAdministrationPage(reviewReportsPath, ({ reviewReports }, headers) =>
    reviewReports.list(headers, "open", 0),
  );
  if (!read.value)
    return (
      <ModerationUnavailable
        title={msg("Prijavljene recenzije")}
        backHref={adminSectionPath("rules")}
        backLabel="Prijave i pravila"
        missing={msg(
          "Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.",
        )}
        status={read.status}
      />
    );
  return <ReviewReports initial={read.value} />;
}
