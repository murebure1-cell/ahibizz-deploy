import type { Metadata } from "next";
import Link from "next/link";
import { AhiLogo } from "../components/brand/AhiLogo";
import styles from "../components/directory/public-search.module.css";
import { homePath } from "../lib/front-page";
import { getTranslator } from "../server/i18n";
import { currentOpening } from "../server/opening-gate";

export const metadata: Metadata = { title: "Stranica nije pronađena" };

// Unmatched URLs render outside the public route group, so this page carries its own brand link.
export default async function NotFound() {
  const t = await getTranslator();
  // While the app is closed the way on is the landing page, not a page of the app.
  const closed = currentOpening().closed;
  const home = closed ? "/" : homePath;
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <Link
        href={home}
        className="brand"
        aria-label={t("AhiBizz — početna")}
        style={{ display: "inline-block", marginBottom: 24 }}
      >
        <AhiLogo decorative />
      </Link>
      <section className={styles.unavailable}>
        <h1>{t("Stranica nije pronađena.")}</h1>
        <p>{t("Link je možda pogrešan ili je stranica uklonjena.")}</p>
        <p style={{ display: "flex", flexWrap: "wrap", gap: 18, marginTop: 14 }}>
          <Link className="text-link" href={home}>
            {t("Početna")}
          </Link>
          {!closed && (
            <Link className="text-link" href="/pretraga">
              {t("Istraži djelatnosti")}
            </Link>
          )}
          <Link className="text-link" href="/pomoc">
            {t("Pomoć")}
          </Link>
        </p>
      </section>
    </main>
  );
}
