import { msg } from "../../lib/i18n/translate";

/**
 * The four cards in the picture of the app beside the landing page's heading. The businesses
 * are made up and stay as written in every language; only the plain words (a category, "open")
 * are translated. The photographs are the stock ones the design previews already use.
 */
export const heroMockCards = [
  { name: "Restoran Sofra", photo: "/preview/cafe.webp", line: ["Sarajevo", msg("otvoreno")] },
  { name: "Studio Lana", photo: "/preview/studio.webp", line: [msg("Ljepota"), "Sarajevo"] },
  { name: "Apartmani Panonika", photo: "/preview/detail.webp", line: [msg("Smještaj"), "Tuzla"] },
  { name: "Majstor Edin", photo: "/preview/service.webp", line: [msg("Majstori"), "Zenica"] },
] as const;

export const heroMockChips = [msg("Hrana"), msg("Smještaj"), msg("Vozila")] as const;

/**
 * The made-up person who joins in the heading's phone (SignUpDemo). Not a real account: the
 * address is on an example domain and nothing is sent.
 */
export const signUpSample = {
  name: "Amra Hodžić",
  email: "amra@primjer.ba",
  cover: "/preview/detail.webp",
} as const;
