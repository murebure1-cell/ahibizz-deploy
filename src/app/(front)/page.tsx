import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";
import { PublicFrame } from "../../components/design/PublicFrame";
import { DirectoryHome } from "../../components/home/DirectoryHome";
import { LandingPage } from "../../components/landing/LandingPage";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { type FrontPage, fromInstalledApp, frontPage } from "../../lib/front-page";
import { msg } from "../../lib/i18n/translate";
import { openingPath } from "../../lib/opening";
import { visitorSignedIn } from "../../server/front-visitor";
import { titled } from "../../server/i18n";
import { currentOpening, openingVisitor } from "../../server/opening-gate";

export const dynamic = "force-dynamic";

type Search = Promise<{ mjesto?: string | string[]; source?: string | string[] }>;

/**
 * Landing page or directory home, decided here on the server and drawn at the same address:
 * no rewrite (see lib/front-page.ts for who gets which). This page stands outside app/(public)
 * so the landing page can carry its own header and footer; the directory home gets the app's
 * frame here instead of from that layout. It is also outside that layout's gate, so while the
 * app is closed it sends everyone who would get the directory home, the administration apart,
 * to "Uskoro otvaramo" itself.
 */
const decide = cache(async (installedApp: boolean): Promise<FrontPage> => {
  if (currentOpening().closed) {
    const visitor = await openingVisitor();
    return frontPage({
      playEdition: IS_PLAY_EDITION,
      installedApp,
      signedIn: visitor !== "guest",
      closed: visitor !== "administration",
    });
  }
  if (IS_PLAY_EDITION || installedApp)
    return frontPage({ playEdition: IS_PLAY_EDITION, installedApp, signedIn: false });
  return frontPage({
    playEdition: false,
    installedApp: false,
    signedIn: await visitorSignedIn(),
  });
});

const landingMetadata = titled("Lokalne djelatnosti i ljudi, na jednom mjestu", {
  description: msg(
    "Pronađi restoran, majstora, smještaj ili vozilo u svom gradu. Ako imaš posao, objavi ga i primaj poruke, termine i rezervacije.",
  ),
});

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Search;
}): Promise<Metadata> {
  const { source } = await searchParams;
  // The directory home keeps the app's default title, as before.
  return (await decide(fromInstalledApp(source))) === "landing" ? landingMetadata() : {};
}

export default async function FrontPageRoute({ searchParams }: { searchParams: Search }) {
  const { mjesto, source } = await searchParams;
  const page = await decide(fromInstalledApp(source));
  if (page === "opening") redirect(openingPath);
  if (page === "landing") return <LandingPage />;
  return (
    <PublicFrame>
      <DirectoryHome mjesto={mjesto} />
    </PublicFrame>
  );
}
