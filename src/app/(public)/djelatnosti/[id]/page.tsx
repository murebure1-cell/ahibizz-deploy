import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Fragment, type ReactNode, Suspense } from "react";
import { BusinessAkcijeBlock } from "../../../../components/akcije/AkcijaList";
import { PublicBooking } from "../../../../components/booking/PublicBooking";
import { isNewHere } from "../../../../components/directory/new-here";
import { PublicBusinessProfile } from "../../../../components/directory/PublicBusinessProfile";
import profileStyles from "../../../../components/directory/public-profile.module.css";
import styles from "../../../../components/directory/public-search.module.css";
import { BusinessMenuBlock } from "../../../../components/menu-offer/BusinessMenuSections";
import { RentalFleet } from "../../../../components/rentals/RentalFleet";
import { StayUnits } from "../../../../components/stays/StayUnits";
import { ViewBeacon } from "../../../../components/ViewBeacon";
import {
  type DirectorySearchParams,
  directorySearchSuffix,
} from "../../../../lib/directory-navigation";
import { reportBusinessPath } from "../../../../lib/moderation";
import { getBookingService } from "../../../../server/booking";
import { getConnectionsService } from "../../../../server/connections";
import { DirectoryAccessError, getPublicDirectoryService } from "../../../../server/directory";
import { readBusinessOwner } from "../../../../server/directory/business-owner";
import { publicBusinessView } from "../../../../server/directory/public-view";
import { getTranslator } from "../../../../server/i18n";
import { getModerationServices } from "../../../../server/moderation";
import { closedToVisitor, requireOpen } from "../../../../server/opening-gate";
import { listPublicReels } from "../../../../server/reels/service";
import { currentReelViewer } from "../../../../server/reels/viewer";
import { getRentalService } from "../../../../server/rentals/service";
import { cameFromPlace } from "../../../../server/screen-back";
import { sisterBenefitsOn } from "../../../../server/sister-benefits";
import { getStayService } from "../../../../server/stays/service";

export const dynamic = "force-dynamic";

/** The lists a business is opened from; its way back leads to the one the visitor came from. */
const businessBackPlaces = [
  "/pocetna",
  "/pretraga",
  "/kategorije",
  "/mapa",
  "/ljudi",
  "/reels",
  "/nalog",
  "/sacuvane-pretrage",
  "/administracija",
  "/sadrzaj",
];

const businessIdPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
/**
 * Whether the signed-in visitor owns this business: the owner gets no "Prijavi kršenje pravila".
 * A guest is never asked; a failed read leaves the link (the report is open to anyone).
 */
async function ownsBusiness(id: string): Promise<boolean> {
  const requestHeaders = await headers();
  if (!requestHeaders.get("cookie")) return false;
  const own = await getModerationServices()
    ?.own.own(requestHeaders)
    .catch(() => []);
  return Boolean(own?.some((business) => business.businessId === id));
}
// Metadata and the page read the same public profile once per request.
const readPublicBusiness = cache((id: string) => {
  const service = getPublicDirectoryService();
  return service ? service.readPublic(id) : Promise.resolve(null);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const t = await getTranslator();
  const fallback: Metadata = { title: t("Poslovni profil") };
  // The title is written beside the redirect of a closed app, so it must not name the business.
  if ((await closedToVisitor()) || !businessIdPattern.test(id)) return fallback;
  const business = await readPublicBusiness(id).catch(() => null);
  if (!business?.title?.trim()) return fallback;
  const title = business.city?.trim()
    ? `${business.title.trim()} – ${business.city.trim()}`
    : business.title.trim();
  const summary = business.description?.replace(/\s+/g, " ").trim();
  const description = summary
    ? summary.length > 160
      ? `${summary.slice(0, 157).trimEnd()}…`
      : summary
    : undefined;
  return {
    title,
    ...(description ? { description } : {}),
    openGraph: { title, ...(description ? { description } : {}) },
  };
}

type Offer = {
  id: string;
  label: string;
  content: Promise<ReactNode>;
};

async function ListingOffer({ offer, link = false }: { offer: Offer; link?: boolean }) {
  const content = await offer.content;
  if (!content) return null;
  return link ? (
    <a
      href={`#${offer.id}`}
      className={offer.id === "business-appointments" ? profileStyles.appointmentsLink : undefined}
    >
      {offer.label}
    </a>
  ) : (
    <section id={offer.id} className={profileStyles.appointments} aria-label={offer.label}>
      {content}
    </section>
  );
}

export default async function PublicBusinessPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<DirectorySearchParams>;
}) {
  await requireOpen();
  const [{ id }, search, t] = await Promise.all([params, searchParams, getTranslator()]);
  if (!businessIdPattern.test(id)) notFound();
  try {
    const service = getPublicDirectoryService();
    if (service) {
      const [business, { categories }] = await Promise.all([
        readPublicBusiness(id).then((value) => value ?? service.readPublic(id)),
        service.categories().catch(() => ({ categories: [] })),
      ]);
      const rentsCars = categories.some(
        (c) =>
          c.vehicleRental &&
          (c.id === business.categoryId ||
            c.id === business.subcategoryId ||
            business.extraSubcategoryIds?.includes(c.id)),
      );
      const hostsGuests = categories.some(
        (c) =>
          c.accommodation &&
          (c.id === business.categoryId ||
            c.id === business.subcategoryId ||
            business.extraSubcategoryIds?.includes(c.id)),
      );
      // Start each offer once and share it between its link, section, and section.
      const booking = Promise.resolve()
        .then(() => getBookingService()?.publicConfig(id))
        .catch(() => null);
      const rentals = rentsCars
        ? Promise.resolve()
            .then(() => getRentalService()?.publicCatalog(id))
            .catch(() => undefined)
        : Promise.resolve(undefined);
      const stays = hostsGuests
        ? Promise.resolve()
            .then(() => getStayService()?.publicCatalog(id))
            .catch(() => undefined)
        : Promise.resolve(undefined);
      const offers: Offer[] = [
        {
          id: "business-stays",
          label: t("Smještaj"),
          content: stays.then((catalog) =>
            hostsGuests && (!catalog || catalog.units.length > 0) ? (
              <StayUnits
                key={id}
                businessId={id}
                photos={business.media?.gallery}
                initialCatalog={catalog ?? undefined}
              />
            ) : null,
          ),
        },
        {
          id: "business-rentals",
          label: t("Automobili"),
          content: rentals.then((catalog) =>
            rentsCars && (!catalog || catalog.vehicles.length > 0) ? (
              <RentalFleet
                businessId={id}
                photos={business.media?.gallery}
                initialCatalog={catalog ?? undefined}
              />
            ) : null,
          ),
        },
        {
          id: "business-appointments",
          label: t("Termini"),
          content: booking.then(async (configuration) =>
            !hostsGuests || (configuration?.enabled && configuration.services.length > 0) ? (
              <PublicBooking
                businessId={id}
                configuration={configuration ?? null}
                // The choice only matters where a woman is on the staff list.
                sisterBenefits={
                  configuration?.staff?.some((person) => person.woman)
                    ? await sisterBenefitsOn(await headers())
                    : false
                }
              />
            ) : null,
          ),
        },
      ];
      // Live Reels open as a story from the ring on the logo (drawn 2026-11-27).
      const owner = await ownsBusiness(id);
      const viewer = await getConnectionsService()
        ?.readViewer(await headers())
        .catch(() => null);
      const storyHref = (await listPublicReels(id, 1, 0, await currentReelViewer()).catch(() => []))
        .length
        ? `/story/${id}`
        : undefined;
      // The wide button of the phone's bar, as the app picks it: a term, a vehicle, then a room.
      const [terms, fleet, rooms] = await Promise.all([booking, rentals, stays]);
      const mainAction =
        terms?.enabled && terms.services.length > 0
          ? { label: t("Zakaži termin"), href: "#business-appointments" }
          : fleet?.vehicles.length
            ? { label: t("Iznajmi vozilo"), href: `/djelatnosti/${id}/ponuda?vrsta=vozila` }
            : rooms?.units.length
              ? { label: t("Rezerviši smještaj"), href: `/djelatnosti/${id}/ponuda?vrsta=smjestaj` }
              : undefined;
      return (
        <main id="glavni-sadrzaj">
          <ViewBeacon kind="business" id={business.id} />
          <PublicBusinessProfile
            backHref={
              (await cameFromPlace(businessBackPlaces)) ??
              `/pretraga${directorySearchSuffix(search)}`
            }
            business={publicBusinessView(business, categories)}
            storyHref={storyHref}
            newSince={isNewHere(business, new Date())}
            mainAction={mainAction}
            ruleReportHref={owner ? undefined : reportBusinessPath(business.id)}
            ownerPerson={await readBusinessOwner(business.id, viewer?.id)}
            offerLinks={offers.map((offer) => (
              <Suspense key={offer.id} fallback={null}>
                <ListingOffer offer={offer} link />
              </Suspense>
            ))}
            offerSections={[
              <Suspense key="business-offers" fallback={null}>
                <BusinessAkcijeBlock businessId={id} />
              </Suspense>,
              <Suspense key="business-menu" fallback={null}>
                <BusinessMenuBlock businessId={id} />
              </Suspense>,
              ...offers.map((offer) => (
                <Fragment key={offer.id}>
                  <Suspense fallback={null}>
                    <ListingOffer offer={offer} />
                  </Suspense>
                </Fragment>
              )),
            ]}
          />
        </main>
      );
    }
  } catch (error) {
    if (error instanceof DirectoryAccessError && error.status === 404) notFound();
  }
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <section className={styles.unavailable}>
        <h1>
          {t("Profil trenutno nije dostupan. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
        </h1>
        <p>{t("Pokušaj ponovo kasnije.")}</p>
        <Link className="text-link" href="/pretraga">
          {t("Nazad na pretragu")}
        </Link>
      </section>
    </main>
  );
}
