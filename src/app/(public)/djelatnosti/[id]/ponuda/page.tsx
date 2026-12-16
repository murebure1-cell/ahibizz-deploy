import { notFound } from "next/navigation";
import { OfferRequest } from "../../../../../components/offers/OfferRequest";
import styles from "../../../../../components/offers/offers.module.css";
import { rowStyles, ScreenBar } from "../../../../../components/ui/Rows";
import { getPublicDirectoryService } from "../../../../../server/directory";
import { getTranslator, titled } from "../../../../../server/i18n";
import { requireOpen } from "../../../../../server/opening-gate";
import { getRentalService } from "../../../../../server/rentals/service";
import { getStayService } from "../../../../../server/stays/service";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Zatraži ponudu");

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

/** "Zatraži ponudu" (?vrsta=vozila|smjestaj&stavka=<id>): a vehicle or a room from one business. */
export default async function OfferRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ vrsta?: string; stavka?: string }>;
}) {
  await requireOpen();
  const [{ id }, query, t] = await Promise.all([params, searchParams, getTranslator()]);
  if (!uuid.test(id)) notFound();
  const stays = query.vrsta === "smjestaj";
  const [business, rental, stay] = await Promise.all([
    Promise.resolve()
      .then(() => getPublicDirectoryService()?.readPublic(id))
      .catch(() => null),
    stays
      ? undefined
      : Promise.resolve()
          .then(() => getRentalService()?.publicCatalog(id))
          .catch(() => undefined),
    stays
      ? Promise.resolve()
          .then(() => getStayService()?.publicCatalog(id))
          .catch(() => undefined)
      : undefined,
  ]);
  if (!business) notFound();
  const catalog = stays ? stay : rental;
  return (
    <main id="glavni-sadrzaj" className={`${rowStyles.screen} ${styles.screen}`}>
      <ScreenBar
        title={stays ? t("Smještaj") : t("Najam vozila")}
        backHref={`/djelatnosti/${id}`}
        backLabel={t("Djelatnost")}
      />
      {catalog?.eligible ? (
        <OfferRequest
          businessId={id}
          kind={stays ? "stay" : "rental"}
          rental={rental ?? undefined}
          stay={stay ?? undefined}
          photos={business.media?.gallery}
          chosen={query.stavka}
        />
      ) : (
        <p className={rowStyles.footnote} role="status">
          {catalog
            ? stays
              ? t("Ova djelatnost trenutno nema ponudu za smještaj.")
              : t("Ova djelatnost trenutno nema ponudu za najam.")
            : t("Ovo trenutno nije dostupno. Pokušaj kasnije.")}
        </p>
      )}
    </main>
  );
}
