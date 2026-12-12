import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Fragment, type ReactNode, Suspense } from "react";
import { PublicBooking } from "../../../../components/booking/PublicBooking";
import { PublicBusinessProfile } from "../../../../components/directory/PublicBusinessProfile";
import profileStyles from "../../../../components/directory/public-profile.module.css";
import styles from "../../../../components/directory/public-search.module.css";
import { BusinessMenuBlock } from "../../../../components/menu-offer/BusinessMenuSections";
import { RentalFleet } from "../../../../components/rentals/RentalFleet";
import { StayUnits } from "../../../../components/stays/StayUnits";
import { ViewBeacon } from "../../../../components/ViewBeacon";
import { bookingMoney } from "../../../../lib/booking";
import {
  type DirectorySearchParams,
  directorySearchSuffix,
} from "../../../../lib/directory-navigation";
import { bosnianForm, msg } from "../../../../lib/i18n/translate";
import { reportBusinessPath } from "../../../../lib/moderation";
import type { RentalVehicle } from "../../../../lib/rentals";
import type { StayUnit } from "../../../../lib/stays";
import { getBookingService } from "../../../../server/booking";
import { DirectoryAccessError, getPublicDirectoryService } from "../../../../server/directory";
import { readBusinessOwner } from "../../../../server/directory/business-owner";
import { publicBusinessView } from "../../../../server/directory/public-view";
import { getTranslator } from "../../../../server/i18n";
import { getModerationServices } from "../../../../server/moderation";
import { closedToVisitor, requireOpen } from "../../../../server/opening-gate";
import { listPublicReels } from "../../../../server/reels/service";
import { currentReelViewer } from "../../../../server/reels/viewer";
import { getRentalService } from "../../../../server/rentals/service";
import { sisterBenefitsOn } from "../../../../server/sister-benefits";
import { getStayService } from "../../../../server/stays/service";

export const dynamic = "force-dynamic";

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

/**
 * What the profile's bar offers a business that takes requests for a stay or a vehicle: the way
 * to that section (the request opens from it), and beside the button the price the owner entered
 * or how many vehicles there are. Nothing here is counted or discounted.
 */
function requestOffer(
  t: Awaited<ReturnType<typeof getTranslator>>,
  units: readonly StayUnit[],
  vehicles: readonly RentalVehicle[],
) {
  if (units.length) {
    const lowest = Math.min(...units.map((unit) => unit.priceMinor));
    const perNight = `${bookingMoney(lowest)} / ${t("noć")}`;
    return {
      services: 0,
      offer: {
        href: "#business-stays",
        label: t("Rezerviši"),
        summary: units.some((unit) => unit.priceMinor !== lowest)
          ? t("od {iznos}", { iznos: perNight })
          : perNight,
        title: t("Rezervacija u aplikaciji"),
        note: t("Zahtjev odmah zauzima jedinicu. Vlasnik ga potvrđuje ili odbija."),
      },
    };
  }
  if (vehicles.length)
    return {
      services: 0,
      offer: {
        href: "#business-rentals",
        label: t("Rezerviši"),
        summary: t(
          bosnianForm(vehicles.length, msg("{n} vozilo"), msg("{n} vozila"), msg("{n} vozila")),
          { n: vehicles.length },
        ),
        title: t("Rezervacija u aplikaciji"),
        note: t("Zahtjev odmah zauzima vozilo. Vlasnik ga potvrđuje ili odbija."),
      },
    };
  return null;
}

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
      // The bar at the bottom books where the business takes appointments in the app; one that
      // takes requests for a stay or a vehicle instead opens that request.
      const [configuration, stayCatalog, rentalCatalog] = await Promise.all([
        booking,
        stays,
        rentals,
      ]);
      const bookable =
        configuration?.enabled && configuration.services.length > 0
          ? { services: configuration.services.length }
          : requestOffer(t, stayCatalog?.units ?? [], rentalCatalog?.vehicles ?? []);
      const storyHref = (await listPublicReels(id, 1, 0, await currentReelViewer()).catch(() => []))
        .length
        ? `/story/${id}`
        : undefined;
      return (
        <main id="glavni-sadrzaj">
          <ViewBeacon kind="business" id={business.id} />
          <PublicBusinessProfile
            backHref={`/pretraga${directorySearchSuffix(search)}`}
            business={publicBusinessView(business, categories)}
            storyHref={storyHref}
            booking={bookable}
            ruleReportHref={owner ? undefined : reportBusinessPath(business.id)}
            ownerPerson={await readBusinessOwner(business.id)}
            offerLinks={offers.map((offer) => (
              <Suspense key={offer.id} fallback={null}>
                <ListingOffer offer={offer} link />
              </Suspense>
            ))}
            offerSections={[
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
        <h1>{t("Profil trenutno nije dostupan.")}</h1>
        <p>{t("Pokušaj ponovo kasnije.")}</p>
        <Link className="text-link" href="/pretraga">
          {t("Nazad na pretragu")}
        </Link>
      </section>
    </main>
  );
}
