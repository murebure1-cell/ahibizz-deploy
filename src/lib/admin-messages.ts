import type { PositiveItem } from "./admin-overview";

/**
 * Prepared messages the administration may send to a business owner. Nothing here is ever sent
 * by itself: the administrator opens the message, may change it, and presses Pošalji. It goes as
 * an ordinary message from the administration account into the business conversation, so the
 * owner sees it in Poruke and Obavijesti; no e-mail is written.
 *
 * The texts use ti, stay gender-neutral, name no price or payment, and never promise an identity
 * or Halal badge (a članarina does not grant one).
 */
export const messageTemplateIds = [
  "najposjeceniji",
  "najposjeceniji-kategorija",
  "termini",
  "rast",
  "isticanje",
  "mapa",
  "dopuna",
] as const;
export type MessageTemplateId = (typeof messageTemplateIds)[number];

type Template = { title: string; body: string; positive: boolean };

export const messageTemplates: Record<MessageTemplateId, Template> = {
  najposjeceniji: {
    title: "Trenutno si najposjećeniji profil",
    body: "Trenutno si najposjećeniji profil u kategoriji {kategorija} u gradu {grad}. Ljudi te traže, samo nastavi.",
    positive: true,
  },
  // A business without a city: it leads its whole category, cities included (src/server/admin-overview.ts).
  "najposjeceniji-kategorija": {
    title: "Trenutno si najposjećeniji profil",
    body: "Trenutno si najposjećeniji profil u kategoriji {kategorija}. Ljudi te traže, samo nastavi.",
    positive: true,
  },
  termini: {
    title: "Najviše termina",
    body: "Ove sedmice imaš najviše termina: {n}.",
    positive: true,
  },
  rast: {
    title: "Pregledi rastu",
    body: "Pregledi su ti porasli {p} % za 30 dana.",
    positive: true,
  },
  isticanje: {
    title: "Isticanje uskoro ističe",
    body: "Isticanje ističe {datum}. Želiš li ga produžiti?",
    positive: false,
  },
  mapa: {
    title: "Dodaj tačku na mapi",
    body: "Kupci te ne mogu naći na mapi. Dodaj tačku, treba ti minuta.",
    positive: false,
  },
  // Draft wording; the owner has not written this one yet (docs/ADMIN.md).
  dopuna: {
    title: "Dopuni profil",
    body: "Profilu nedostaju slike ili opis. Dodaj nekoliko slika i par rečenica o tome šta nudiš, da te kupci lakše izaberu.",
    positive: false,
  },
};

/** The placeholders one template needs, in the order they appear. */
export function templateFields(id: MessageTemplateId): string[] {
  return [...messageTemplates[id].body.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? "");
}

/**
 * Fills a template. A missing or empty value is refused rather than left as "{grad}" or blank,
 * so a message never goes out with a hole in it.
 */
export function fillTemplate(id: MessageTemplateId, values: Record<string, string>): string {
  return messageTemplates[id].body.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = Object.hasOwn(values, name) ? values[name]?.trim() : "";
    if (!value) throw new Error(`missing_template_value:${name}`);
    return value;
  });
}

/** What deserves a word of praise: the line that says why, and the message prepared for it. */
export function praise(item: PositiveItem): {
  detail: string;
  template: MessageTemplateId;
  values: Record<string, string>;
} {
  if (item.kind === "termini")
    return {
      detail: `Najviše termina ove sedmice: ${item.value}`,
      template: "termini",
      values: { n: String(item.value) },
    };
  if (item.kind === "rast")
    return {
      detail: `Pregledi +${item.percent} % za 30 dana`,
      template: "rast",
      values: { p: String(item.percent ?? 0) },
    };
  return {
    detail: `Najposjećeniji: ${item.category}${item.city ? `, ${item.city}` : ""} · ${item.value} pregleda za 7 dana`,
    template: item.city ? "najposjeceniji" : "najposjeceniji-kategorija",
    values: { kategorija: item.category, ...(item.city ? { grad: item.city } : {}) },
  };
}

/** The longest message the administration may send, the same bound as the messaging service. */
export const adminMessageLimit = 2000;
