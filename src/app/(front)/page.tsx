import type { Metadata } from "next";
import { cache } from "react";
import { PublicFrame } from "../../components/design/PublicFrame";
import { DirectoryHome } from "../../components/home/DirectoryHome";
import { LandingPage } from "../../components/landing/LandingPage";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { type FrontPage, fromInstalledApp, frontPage } from "../../lib/front-page";
import { msg } from "../../lib/i18n/translate";
import { visitorSignedIn } from "../../server/front-visitor";
import { titled } from "../../server/i18n";

export const dynamic = "force-dynamic";

type Search = Promise<{ mjesto?: string | string[]; source?: string | string[] }>;

/**
 * Landing page or directory home, decided here on the server and drawn at the same address:
 * no redirect and no rewrite (see lib/front-page.ts for who gets which). This page stands
 * outside app/(public) so the landing page can carry its own header and footer; the directory
 * home gets the app's frame here instead of from that layout.
 */
const decide = cache(async (installedApp: boolean): Promise<FrontPage> => {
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
  if ((await decide(fromInstalledApp(source))) === "landing") return <LandingPage />;
  return (
    <PublicFrame>
      <DirectoryHome mjesto={mjesto} />
    </PublicFrame>
  );
}
