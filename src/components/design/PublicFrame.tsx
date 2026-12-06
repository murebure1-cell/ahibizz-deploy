import type { ReactNode } from "react";
import {
  googleMapIdMeta,
  googleMapsKeyMeta,
  readGoogleMapId,
  readGoogleMapsKey,
} from "../../lib/google-maps";
import { getSupportConfig } from "../../lib/support";
import { designCss } from "../../lib/visual-design";
import { billingOffered } from "../../server/billing/config";
import { readPublishedDesign } from "../../server/visual-design-store";
import { BillingOffer } from "../billing/BillingOffer";
import { SiteFooter } from "../SiteFooter";
import { SiteHeader } from "../SiteHeader";
import { PublicShell } from "./AppProviders";

/**
 * The app's own frame: header, footer, dock and the published design. Every page under
 * app/(public) gets it from the layout there; the front page ("/") stands outside that layout,
 * because it may be the landing page with its own header and footer, and puts the directory
 * home in this frame itself.
 */
export async function PublicFrame({ children }: { children: ReactNode }) {
  const design = await readPublishedDesign();
  // Read at request time so setting the key on the server needs no rebuild.
  const mapsKey = readGoogleMapsKey(process.env.GOOGLE_MAPS_API_KEY);
  const mapId = mapsKey ? readGoogleMapId(process.env.GOOGLE_MAPS_MAP_ID) : null;
  return (
    <PublicShell
      header={
        <>
          {mapsKey && <meta name={googleMapsKeyMeta} content={mapsKey} />}
          {mapId && <meta name={googleMapIdMeta} content={mapId} />}
          <SiteHeader supportAvailable={getSupportConfig() !== null} />
        </>
      }
      footer={<SiteFooter />}
      stylesheet={<style id="ahibizz-published-design">{designCss(design)}</style>}
    >
      <BillingOffer offered={billingOffered()}>{children}</BillingOffer>
    </PublicShell>
  );
}
