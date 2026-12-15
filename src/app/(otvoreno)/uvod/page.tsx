import { IntroSlides } from "../../../components/intro/IntroSlides";
import { titled } from "../../../server/i18n";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Uvod");

/**
 * The intro with slides (UlazApp "uvod", 2026-12-14). A guest opening the installed app sees it
 * once (components/intro/IntroOnce.tsx); anyone may open it here. It stays open while the app is
 * closed, and leads only to signing in, which is open too.
 */
export default async function IntroPage() {
  return <IntroSlides />;
}
