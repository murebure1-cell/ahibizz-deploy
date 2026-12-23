/** The one thing the administration's lists say of a business: what stops it, what waits, what it lacks. */
export type BusinessFacts = {
  status: "draft" | "pending" | "published" | "archived";
  suspended: boolean;
  /** Published, with changes or new pictures sent for a look. */
  changes: boolean;
  hasPin: boolean;
  hasPhoto: boolean;
};
export type BusinessStanding = {
  label: string;
  tone?: "danger" | "warn" | "accent";
  /** What the button of its row does. */
  act: "Pregledaj" | "Dopuni" | "Otvori";
};
export function businessStanding(facts: BusinessFacts): BusinessStanding {
  if (facts.suspended) return { label: "Suspendovana", tone: "danger", act: "Otvori" };
  if (facts.status === "archived") return { label: "Sakrivena", act: "Otvori" };
  if (facts.status === "pending")
    return { label: "Nova, čeka pregled", tone: "accent", act: "Pregledaj" };
  if (facts.status === "draft") return { label: "Nacrt", act: "Otvori" };
  if (facts.changes) return { label: "Izmjene čekaju pregled", tone: "accent", act: "Pregledaj" };
  if (!facts.hasPin) return { label: "Bez tačke na mapi", tone: "warn", act: "Dopuni" };
  if (!facts.hasPhoto) return { label: "Bez fotografije", tone: "warn", act: "Dopuni" };
  return { label: "Objavljena", act: "Otvori" };
}
