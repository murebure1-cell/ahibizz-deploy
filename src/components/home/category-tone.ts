/**
 * The colour family of a category in the fifth version (prototype v5, KAT): the name of the
 * `.kat-*` class in globals.css that sets --kat, --kat-soft, --kat-rub and --kat-obrnuto. A main
 * category is found by its slug (migration 0076) and otherwise by its name, as categoryIcon reads
 * the icon; a category the palette does not name gets none and stays neutral.
 */
export type CategoryTone =
  | "restorani"
  | "mesnice"
  | "ljepota"
  | "za-zene"
  | "autoservisi"
  | "smjestaj"
  | "majstori"
  | "sve-za-dom"
  | "selidbe";

/**
 * The real main categories, each with the family of the prototype's category it stands for:
 * related categories share a colour, as the palette allows six (ahi-media
 * redizajn/visual-v2.md, "Boje kategorija"). Islamske potrebe, IT i marketing, Ljubimci i
 * veterina, Obrazovanje i djeca, Poljoprivreda, Poslovne usluge, Proizvodnja i trgovina, Sport i
 * rekreacija, Vjenčanja i događaji and Zdravstvo have no family on the drawing and stay neutral
 * until one is chosen for them.
 */
export const categorySlugTones: Readonly<Record<string, CategoryTone>> = {
  "ugostiteljski-objekti": "restorani",
  namirnice: "restorani",
  mesnice: "mesnice",
  "ljepota-i-zdravlje": "ljepota",
  "auto-moto-servisi": "autoservisi",
  smjestaj: "smjestaj",
  "turizam-i-putovanja": "smjestaj",
  servisi: "majstori",
  "popravke-i-licne-usluge": "majstori",
  "gradjevina-i-nekretnine": "majstori",
  "sve-za-dom": "sve-za-dom",
  "ciscenje-i-odrzavanje": "sve-za-dom",
  "transport-i-logistika": "selidbe",
};

export function categoryTone(
  name: string | null | undefined,
  slug?: string | null,
): CategoryTone | undefined {
  if (slug && Object.hasOwn(categorySlugTones, slug)) return categorySlugTones[slug];
  const label = (name ?? "").toLocaleLowerCase("bs");
  if (!label) return undefined;
  if (/mesn|mesar/.test(label)) return "mesnice";
  if (
    /ugostitelj|restoran|kafi[ćc]|kafan|bistro|prehran|hran[ae]|pekar|slastic|namirnic/.test(label)
  )
    return "restorani";
  if (/\bza [žz]ene\b|[žz]ensk/.test(label)) return "za-zene";
  if (/ljepot|frizer|kozmeti|salon|berber|njeg/.test(label)) return "ljepota";
  if (/vozil|automobil|\bauto|moto|vulkaniz/.test(label)) return "autoservisi";
  if (/smje[šs]taj|apartman|hotel|no[ćc]enj|hostel|turiz|putovanj/.test(label)) return "smjestaj";
  if (/selidb|transport|prevoz|logistik/.test(label)) return "selidbe";
  if (/\bdom\b|namje[šs]taj|ure[đd]enj|enterijer|[čc]i[šs][ćc]enj|odr[žz]avanj/.test(label))
    return "sve-za-dom";
  if (/servis|majstor|popravk|instalac|moler|grad[ji]|gra[đd]evin/.test(label)) return "majstori";
  return undefined;
}

/** The class to put on an element for its category's colours, or an empty string. */
export function categoryToneClass(name: string | null | undefined, slug?: string | null): string {
  const tone = categoryTone(name, slug);
  return tone ? `kat-${tone}` : "";
}
