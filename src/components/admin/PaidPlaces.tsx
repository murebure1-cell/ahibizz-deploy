"use client";

import Link from "next/link";
import { useState } from "react";
import { fillTemplate } from "../../lib/admin-messages";
import { adminBusinessPath, memberCardPath } from "../../lib/admin-navigation";
import { plainDate } from "../../lib/admin-overview";
import { accountDateInSentence } from "../../lib/display-date";
import type { ActivePlace } from "../../server/admin/places";
import { PanelList, PanelSection, panel } from "../ui/Panel";
import { type AdminMessage, MessageSheet } from "./MessageSheet";
import styles from "./numbers.module.css";

/** The places that stand now, the one that ends first on top, with a letter to its owner. */
export function PaidPlaces({
  accountId,
  places,
}: {
  accountId: string;
  places: readonly ActivePlace[];
}) {
  const [message, setMessage] = useState<AdminMessage | null>(null);
  return (
    <PanelSection title="Aktivna mjesta" count={places.length}>
      {places.length > 0 ? (
        <div className={panel.scroll}>
          <table className={panel.table}>
            <thead>
              <tr>
                <th scope="col" style={{ width: "20%" }}>
                  Mjesto
                </th>
                <th scope="col" data-wide="" style={{ width: "22%" }}>
                  Djelatnost
                </th>
                <th scope="col" data-wide="" style={{ width: "16%" }}>
                  Vlasnik
                </th>
                <th scope="col" data-wide="" style={{ width: "14%" }}>
                  Domet
                </th>
                <th scope="col" data-wide="" style={{ width: "12%" }}>
                  Do kada
                </th>
                <th scope="col" style={{ width: "16%" }}>
                  <span className={panel.srOnly}>Radnja</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {places.map((place) => (
                <Place
                  key={place.id}
                  place={place}
                  write={() =>
                    setMessage({
                      recipient: place.owner.name,
                      // A place stands only while its business is published (migration 0131).
                      to: { businessId: place.business.id, title: place.business.title },
                      body: fillTemplate("isticanje", {
                        datum: accountDateInSentence(place.endsAt),
                      }),
                    })
                  }
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <PanelList>
          <p className={panel.empty}>Trenutno nema nijednog plaćenog mjesta.</p>
        </PanelList>
      )}
      <MessageSheet accountId={accountId} message={message} onClose={() => setMessage(null)} />
    </PanelSection>
  );
}

function Place({ place, write }: { place: ActivePlace; write: () => void }) {
  const { business, owner } = place;
  const until = (
    <span
      className={place.soon ? panel.tone : undefined}
      data-tone={place.soon ? "warn" : undefined}
    >
      {plainDate(place.endsAt)}
    </span>
  );
  return (
    <tr>
      <td>
        <span className={panel.two}>
          <span>{place.name}</span>
          {place.category && <span>{place.category}</span>}
        </span>
        {/* A phone has no room for the columns that say it. */}
        <span className={panel.narrow}>
          <span className={styles.under}>
            <bdi>{business.title}</bdi> · {place.reach} · do {until}
          </span>
        </span>
      </td>
      <td data-wide="">
        <Link href={adminBusinessPath(business.id)} prefetch={false} className={panel.inline}>
          <bdi>{business.title}</bdi>
        </Link>
      </td>
      <td data-wide="">
        <Link href={memberCardPath(owner.id)} prefetch={false} className={panel.inline}>
          <bdi>{owner.name}</bdi>
        </Link>
      </td>
      <td data-wide="">{place.reach}</td>
      <td data-wide="">{until}</td>
      <td>
        <div className={panel.acts}>
          <button
            type="button"
            className={`${panel.quiet} ${panel.small}`}
            aria-haspopup="dialog"
            onClick={write}
          >
            Napiši poruku
            <span className={panel.srOnly}>: {owner.name}</span>
          </button>
        </div>
      </td>
    </tr>
  );
}
