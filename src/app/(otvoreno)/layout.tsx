import type { ReactNode } from "react";
import { PublicFrame } from "../../components/design/PublicFrame";
import { LandingFooter } from "../../components/landing/LandingFooter";
import { LandingHeader } from "../../components/landing/LandingHeader";
import landing from "../../components/landing/landing.module.css";
import { closedToVisitor, openingVisitor } from "../../server/opening-gate";

/**
 * The pages that stay open while the app is closed: signing in and joining, recovering a
 * password, the legal texts, the instructions for deleting an account, the choice of language
 * and help. They stand apart from app/(public) because that group's layout is the gate of the
 * closed app (see server/opening-gate.ts); the list of open addresses is in lib/opening.ts.
 *
 * With the app open, and for the administration always, they stand in the app's frame. While
 * the app is closed for the visitor they stand between the landing pages' header and footer
 * instead: the app's header, dock and footer lead into pages that visitor cannot open.
 */
export default async function OpenLayout({ children }: { children: ReactNode }) {
  if (!(await closedToVisitor())) return <PublicFrame>{children}</PublicFrame>;
  const signedIn = (await openingVisitor()) !== "guest";
  return (
    <div className={landing.page}>
      {/* The screens that carry their own way back hide both edges on a phone (globals.css). */}
      <div data-frame-edge>
        <LandingHeader signedIn={signedIn} closed />
      </div>
      {children}
      <div data-frame-edge>
        <LandingFooter closed />
      </div>
    </div>
  );
}
