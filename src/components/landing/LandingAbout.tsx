import Image from "next/image";
import { landingAbout, landingSections } from "../../lib/landing";
import { getLandingImage, getLandingTranslator } from "../../server/landing-content";
import shared from "./landing.module.css";
import { RowArrows } from "./RowArrows";

/** The four photos of the cards: crops of the photos on the owner's canvas. */
const aboutPhotos = [
  "/foto/v4-restoran-separe.webp",
  "/foto/v4-enterijer-sto.webp",
  "/foto/v4-selidba-kutija.webp",
  "/foto/v4-restoran-stolovi.webp",
] as const;

/**
 * "Šta je AhiBizz?" in the fifth version (prototype "Web i ulaz", sta-je-ahibizz): the question
 * and the positioning in one sentence beside two arrows, then a row of photo cards, one for each
 * thing AhiBizz does for an owner and the last for where it leads, and where the name comes from.
 */
export async function LandingAbout() {
  const [t, image] = await Promise.all([getLandingTranslator(), getLandingImage()]);
  const rowId = `${landingSections.about}-red`;
  const cards: readonly { pill: string | null; title: string; text: string }[] = [
    ...landingAbout.scenes,
    { pill: null, ...landingAbout.end },
  ];
  return (
    <section
      className={shared.section}
      data-plain=""
      id={landingSections.about}
      aria-labelledby={`${landingSections.about}-naslov`}
    >
      <div className={shared.wrap}>
        <div className={shared.rowHead}>
          <div>
            <h2 id={`${landingSections.about}-naslov`}>{t(landingAbout.title)}</h2>
            <p>{t(landingAbout.lead)}</p>
          </div>
          <RowArrows target={rowId} />
        </div>
        <ul className={shared.cardRow} id={rowId}>
          {cards.map((card, index) => (
            <li className={shared.card} key={card.title}>
              <div className={shared.cardPhoto}>
                <Image
                  src={image(aboutPhotos[index] ?? aboutPhotos[0])}
                  alt=""
                  width={720}
                  height={540}
                  unoptimized
                />
                {card.pill && <span className={shared.cardPill}>{t(card.pill)}</span>}
              </div>
              <div className={shared.cardText}>
                <h3>{t(card.title)}</h3>
                <p>{t(card.text)}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className={shared.smallNote}>{t(landingAbout.origin)}</p>
      </div>
    </section>
  );
}
