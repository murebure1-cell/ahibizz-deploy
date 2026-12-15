import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Row, RowGroup, rowStyles, ScreenBar } from "../../../components/ui/Rows";
import { adminSectionPath, contentPaths } from "../../../lib/admin-navigation";
import {
  AccountAccessError,
  getAccountService,
  type SafeAccountProfile,
} from "../../../server/auth/accounts";
import { getTranslator } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sav sadržaj", robots: { index: false, follow: false } };

const places = [
  {
    href: contentPaths.articles,
    icon: "doc",
    title: "Članci",
    text: "Piši, uređuj i objavljuj članke bloga.",
  },
  {
    href: contentPaths.design,
    icon: "sliders",
    title: "Izgled početne",
    text: "Naslov, fotografija, redoslijed sekcija i boje koje vidi posjetilac.",
  },
  {
    href: contentPaths.categories,
    icon: "layers",
    title: "Kategorije",
    text: "Kategorije i potkategorije u koje se razvrstavaju djelatnosti.",
  },
] as const;

/** The owner's entry to everything a visitor reads. Each page behind it checks the owner again. */
export default async function ContentHome() {
  await requireOpen();
  const loginPath = `/prijava?nastavi=${encodeURIComponent(contentPaths.home)}`;
  let profile: SafeAccountProfile | undefined;
  try {
    const service = getAccountService();
    if (service) profile = await service.read(await headers());
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(loginPath);
  }
  if (profile && profile.role !== "owner") redirect("/nalog");
  const t = await getTranslator();
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title="Sav sadržaj"
        backHref={adminSectionPath("content")}
        backLabel={t("Sadržaj")}
      />
      {!profile ? (
        <p className={rowStyles.lead} role="alert">
          Sadržaj trenutno nije dostupan. Pokušaj ponovo kasnije.
        </p>
      ) : (
        <RowGroup>
          {places.map((place) => (
            <Row
              key={place.href}
              icon={place.icon}
              title={place.title}
              sub={place.text}
              href={place.href}
            />
          ))}
        </RowGroup>
      )}
    </main>
  );
}
