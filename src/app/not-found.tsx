import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "../components/Icon";
import { StatusScreen, statusActionClass } from "../components/StatusScreen";
import { homePath } from "../lib/front-page";
import { getTranslator } from "../server/i18n";
import { currentOpening } from "../server/opening-gate";

export const metadata: Metadata = { title: "Stranica nije pronađena" };

// Board Greska404. Unmatched URLs render outside the public route groups, so the page carries its
// own way home.
export default async function NotFound() {
  const t = await getTranslator();
  // While the app is closed the way on is the landing page, not a page of the app.
  const closed = currentOpening().closed;
  const home = closed ? "/" : homePath;
  return (
    <StatusScreen
      icon={<Icon name="search" aria-hidden="true" />}
      title={t("Stranica ne postoji")}
      text={t("Link je možda star ili je djelatnost uklonjena.")}
      home={home}
      homeLabel={t("AhiBizz — početna")}
    >
      <Link className={statusActionClass.primary} href={home}>
        {t("Na početnu")}
      </Link>
      {closed ? (
        <Link className={statusActionClass.secondary} href="/pomoc">
          {t("Pomoć")}
        </Link>
      ) : (
        <Link className={statusActionClass.secondary} href="/pretraga">
          {t("Pretraži AhiBizz")}
        </Link>
      )}
    </StatusScreen>
  );
}
