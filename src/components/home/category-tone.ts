/**
 * The colour family of a category in the fifth version (prototype v5, KAT): the name of the
 * `.kat-*` class in globals.css that sets --kat, --kat-soft, --kat-rub and --kat-obrnuto. The
 * categories are the administration's, so the family is read from the name, as categoryIcon
 * reads the icon; a category the palette does not name gets none and stays neutral.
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

export function categoryTone(name: string | null | undefined): CategoryTone | undefined {
  const label = (name ?? "").toLocaleLowerCase("bs");
  if (!label) return undefined;
  if (/mesn|mesar/.test(label)) return "mesnice";
  if (/ugostitelj|restoran|kafi[ćc]|kafan|bistro|prehran|hran[ae]|pekar|slastic/.test(label))
    return "restorani";
  if (/\bza [žz]ene\b|[žz]ensk/.test(label)) return "za-zene";
  if (/ljepot|frizer|kozmeti|salon|berber|njeg/.test(label)) return "ljepota";
  if (/vozil|automobil|\bauto|moto|vulkaniz/.test(label)) return "autoservisi";
  if (/smje[šs]taj|apartman|hotel|no[ćc]enj|hostel/.test(label)) return "smjestaj";
  if (/selidb|transport|prevoz|logistik/.test(label)) return "selidbe";
  if (/\bdom\b|namje[šs]taj|ure[đd]enj|enterijer/.test(label)) return "sve-za-dom";
  if (/servis|majstor|popravk|instalac|moler|grad[ji]/.test(label)) return "majstori";
  return undefined;
}

/** The class to put on an element for its category's colours, or an empty string. */
export function categoryToneClass(name: string | null | undefined): string {
  const tone = categoryTone(name);
  return tone ? `kat-${tone}` : "";
}
