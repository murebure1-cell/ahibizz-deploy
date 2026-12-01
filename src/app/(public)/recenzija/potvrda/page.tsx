import { GuestReviewConfirm } from "../../../../components/reviews/GuestReviewConfirm";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Potvrdi recenziju");

/**
 * Where the link in a guest's e-mail leads (R1b). The token is in the fragment, so it never
 * reaches the server with the page; the page publishes nothing until the guest taps the button,
 * so a mail scanner that opens the link changes nothing.
 */
export default async function GuestReviewConfirmPage() {
  await requireOpen();
  return <GuestReviewConfirm />;
}
