import { IS_PLAY_EDITION } from "../../lib/distribution";
import { landingEntry } from "../../lib/landing";
import { billingConfiguration } from "../../server/billing/config";
import { AhiLogo } from "../brand/AhiLogo";
import { WebBottomBar } from "./WebBottomBar";
import { WebHeader } from "./WebHeader";

/**
 * The header of the web pages ("/", "/ekosistem", "/zajednica", "/investment" and, while the app
 * is closed for the visitor, the open pages), as drawn in the prototype "Web i ulaz", with the
 * phone's bottom bar. It is not the app's header. `onLanding` is true only on the landing page
 * itself, which carries the large search. `signedIn` is for the pages a signed-in visitor can
 * open: she sees where she stands instead of "Oglašavanje" and can sign out. `closed` says the
 * app is closed for this visitor: then nothing here leads into it.
 */
export function LandingHeader({
  onLanding = false,
  signedIn = false,
  closed = false,
}: {
  onLanding?: boolean;
  signedIn?: boolean;
  closed?: boolean;
  /** Kept for the callers of the earlier header; the web header stands still. */
  arrive?: boolean;
}) {
  const entry = landingEntry(closed, signedIn);
  const advertising = !IS_PLAY_EDITION && Boolean(billingConfiguration()?.creditProducts);
  return (
    <>
      <WebHeader
        search={onLanding}
        signedIn={signedIn}
        closed={closed}
        entry={entry}
        advertising={advertising}
        pages={!IS_PLAY_EDITION}
        logo={<AhiLogo decorative live />}
      />
      <WebBottomBar signedIn={signedIn} entry={entry} pages={!IS_PLAY_EDITION} />
    </>
  );
}
