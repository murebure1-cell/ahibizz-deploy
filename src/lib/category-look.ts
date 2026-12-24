import type { CategoryKind } from "../components/directory/category-icons";

/**
 * Which colour and icon a main category takes (owner, 2026-12-14: "kategorije u boji", variant B,
 * duotone icons). Read from the category's own Bosnian name, so a renamed or new category still
 * finds its kind by its words; one that matches nothing is "other" (a neutral shop).
 */
const rules: readonly [CategoryKind, RegExp][] = [
  ["stay", /smjest|smjeŝt|hotel|apartman|prenoci/],
  ["auto", /auto|vozil|mehanicar|vulkan/],
  // Before health, so "Zdrava hrana" is groceries, not a clinic.
  ["grocery", /zdrava hrana|dodaci prehran|namirn|market(?!ing)|prodavn|trgovin/],
  ["butcher", /mesn|mesar/],
  ["health", /zdrav|ljekar|apotek|stomat|klinik/],
  ["pets", /ljubim|veterin|zivotinj/],
  ["repair", /poprav|licne usluge|majstor|servis/],
  ["build", /gradjev|gradev|nekretn|izgradn/],
  ["school", /obrazov|djec|skol|kurs/],
  ["business", /poslovn|racunovod|pravn|konsalt/],
  ["it", /\bit\b|marketing|digital|softver/],
  ["events", /vjencan|dogadj|dogad|proslav/],
  ["transport", /transport|logist|prevoz|dostav/],
  ["cleaning", /ciscen|odrzavan|higijen/],
  ["farming", /poljopriv|farm|vocar|basta/],
  ["travel", /turiz|putovan|agencij/],
  ["sport", /sport|rekreac|teretan|fitnes/],
  ["islamic", /islam|halal|dzamij|hadz|umr/],
  ["food", /ugostitelj|hrana|pice|restoran|kafic|kafana|pekar|slastic/],
  ["beauty", /ljepot|njega|frizer|kozmet|salon/],
];

/** Lower case, without diacritics, for matching. */
function plain(name: string): string {
  return name
    .toLocaleLowerCase("bs")
    .replace(/đ/g, "dj")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function categoryKind(name: string | null | undefined): CategoryKind {
  if (!name) return "other";
  const text = plain(name);
  return rules.find(([, rule]) => rule.test(text))?.[0] ?? "other";
}

/**
 * The main category's photograph (owner, 2026-12-24: photographs in place of icons on the home), or
 * null for one that has none yet. Three categories share a kind with another and keep their own.
 * Real photographs from Unsplash under its licence, toned as one series; `v` goes up with the
 * pictures, because browsers keep them for days.
 */
const photoPath = (file: string) => `/images/kategorije/${file}.webp?v=2`;
export function categoryPhoto(name: string | null | undefined): string | null {
  const file = categoryPhotoKey(name);
  return file === "other" ? null : photoPath(file);
}
export function categoryPhotoKey(name: string | null | undefined): string {
  const text = plain(name ?? "");
  return /^servisi/.test(text)
    ? "services"
    : /proizvodnj/.test(text)
      ? "production"
      : /za dom/.test(text)
        ? "home"
        : categoryKind(name);
}

/** The home's five drawn categories, then those whose photographs stand on "Ostale kategorije". */
const drawn = ["grocery", "islamic", "health", "auto", "it", "repair", "stay", "food"].map(
  photoPath,
);
const place = (label: string) => {
  const index = drawn.indexOf(categoryPhoto(label) ?? "");
  return index < 0 ? drawn.length : index;
};

/** The first `count` categories as drawn, and up to three photographs of the ones left out. */
export function homeCategoryTiles<T extends { label: string }>(
  categories: readonly T[],
  count = 5,
) {
  const ordered = [...categories].sort((a, b) => place(a.label) - place(b.label));
  return { tiles: ordered.slice(0, count), more: morePhotos(ordered.slice(count)) };
}
export function morePhotos(categories: readonly { label: string }[]): string[] {
  return [...categories]
    .sort((a, b) => place(a.label) - place(b.label))
    .flatMap(({ label }) => categoryPhoto(label) ?? [])
    .slice(0, 3);
}
