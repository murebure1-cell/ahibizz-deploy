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
  ["grocery", /zdrava hrana|namirn|market(?!ing)|prodavn|trgovin/],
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
