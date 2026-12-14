import Link from "next/link";
import { closedInvitation, landingClosing, landingEntry, landingPaths } from "../../lib/landing";
import { getLandingTranslator } from "../../server/landing-content";
import { InstallCard } from "./InstallCard";
import shared from "./landing.module.css";

/**
 * The closing call in the fifth version (prototype "Web i ulaz", zavrsno): a block in ink with
 * the call and the two ways in, the install card beside it. While the app is closed it says we
 * open soon and write by e-mail, and leads to registration and sign-in only.
 */
export async function LandingClosing({ closed }: { closed: boolean }) {
  const t = await getLandingTranslator();
  const entry = landingEntry(closed);
  return (
    <section className={shared.section} data-plain="">
      <div className={shared.wrap}>
        <div className={shared.closing}>
          <div className={shared.closingText}>
            <h2>{closed ? t(landingClosing.closedTitle) : t(landingClosing.openTitle)}</h2>
            <p>{closed ? t(closedInvitation) : t(landingClosing.openText)}</p>
            <div className={shared.actions}>
              <Link
                className={`button button-primary ${shared.big} ${shared.press}`}
                href={entry.href}
              >
                {t(entry.label)}
              </Link>
              <Link
                className={`button ${shared.big} ${shared.press}`}
                href={closed ? landingPaths.signIn : landingPaths.register}
              >
                {closed ? t("Prijava") : t(landingClosing.openSecond)}
              </Link>
            </div>
          </div>
          <InstallCard />
        </div>
      </div>
    </section>
  );
}
