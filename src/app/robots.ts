import type { MetadataRoute } from "next";
import { probaMode } from "../../scripts/proba-mode.mjs";
import { siteOrigin } from "../server/site-origin";

export const dynamic = "force-dynamic";

/** Search engines may read the public pages; accounts, administration and interfaces stay out. */
export default function robots(): MetadataRoute.Robots {
  // The trial app (docs/handover/PROBA.md) is for the owner alone: nothing of it is listed.
  if (probaMode()) return { rules: { userAgent: "*", disallow: "/" } };
  const origin = siteOrigin();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/nalog",
        "/administracija",
        "/sadrzaj",
        "/meni",
        "/prijava",
        "/registracija",
        "/zaboravljena-lozinka",
        "/nova-lozinka",
        "/blokirani-korisnici",
        "/sacuvane-pretrage",
        "/razvoj-pregled",
      ],
    },
    ...(origin ? { sitemap: `${origin}/sitemap.xml`, host: origin } : {}),
  };
}
