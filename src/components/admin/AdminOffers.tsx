"use client";

import Link from "next/link";
import {
  type OfferRow,
  offerFilterIds,
  offerFilters,
  offerListPath,
  offersPerPage,
  offerViewQuery,
  readOfferPage,
  readOfferView,
} from "../../lib/admin-content";
import { adminBusinessPath, contentBack } from "../../lib/admin-navigation";
import { groupDigits, plainDate } from "../../lib/admin-overview";
import { shortDate } from "../../lib/display-date";
import { bosnian } from "../../lib/i18n/translate";
import { type OfferState, offerBenefit } from "../../lib/offers";
import { PanelChips, panel } from "../ui/Panel";
import { AdminPager, AdminScreen, AdminState } from "./AdminScreen";
import { useAdminResource } from "./admin-data";
import { useListView } from "./list-view";

const states: Record<OfferState, string> = {
  live: "Aktivna",
  upcoming: "Zakazana",
  ended: "Završena",
};

/** "Akcije": what businesses offer with a QR code. An offer is changed on its business. */
export function AdminOffers({ accountId }: { accountId: string }) {
  const { view, show } = useListView(readOfferView, offerListPath);
  const query = offerViewQuery(view);
  const offers = useAdminResource(
    accountId,
    `/api/admin/akcije${query ? `?${query}` : ""}`,
    "offers",
    readOfferPage,
  );
  const data = offers.data;
  return (
    <AdminScreen
      title="Akcije"
      back={contentBack}
      lead="Popusti i pokloni s QR kodom. Akciju mijenjaš na djelatnosti kojoj pripada."
    >
      <PanelChips
        label="Koje akcije"
        chips={offerFilterIds.map((id) => ({
          id,
          label: offerFilters[id],
          count: data?.counts[id],
        }))}
        value={view.show}
        onChange={(next) => show({ show: next })}
      />
      <AdminState of={offers} rows={5} />
      {data && (
        <>
          <div className={panel.scroll} aria-busy={offers.loading}>
            {data.rows.length > 0 ? (
              <table className={panel.table}>
                <thead>
                  <tr>
                    <th scope="col">Djelatnost i akcija</th>
                    <th scope="col">Popust</th>
                    <th scope="col" data-wide="">
                      Vrijedi
                    </th>
                    <th scope="col" data-wide="">
                      Iskorišteno
                    </th>
                    <th scope="col">Stanje</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((offer) => (
                    <Offer key={offer.id} offer={offer} />
                  ))}
                </tbody>
              </table>
            ) : (
              <p className={panel.empty}>
                {view.show === "aktivne"
                  ? "Nijedna akcija sada ne traje."
                  : view.show === "zavrsene"
                    ? "Nijedna akcija još nije završila."
                    : "Još nema nijedne akcije."}
              </p>
            )}
          </div>
          <AdminPager
            page={view.page}
            size={offersPerPage}
            total={data.counts[view.show]}
            onPage={(page) => show({ page })}
          />
        </>
      )}
    </AdminScreen>
  );
}

function Offer({ offer }: { offer: OfferRow }) {
  return (
    <tr>
      <td>
        <Link href={adminBusinessPath(offer.business.id)} prefetch={false} className={panel.who}>
          <span className={panel.two}>
            <span>{offer.business.title}</span>
            <span>{offer.title}</span>
          </span>
        </Link>
      </td>
      <td>
        {offer.kind === "gift" ? `Poklon: ${offer.gift}` : offerBenefit(offer, bosnian, "bs")}
      </td>
      <td data-wide="">
        {shortDate(offer.from)} – {plainDate(offer.to)}
      </td>
      <td data-wide="">
        {offer.maxTotal === null
          ? groupDigits(offer.uses)
          : `${groupDigits(offer.uses)} od ${groupDigits(offer.maxTotal)}`}
      </td>
      <td>
        <span className={panel.tone} data-tone={offer.state === "live" ? "accent" : undefined}>
          {states[offer.state]}
        </span>
      </td>
    </tr>
  );
}
