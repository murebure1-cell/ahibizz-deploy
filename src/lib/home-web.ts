import type { AccountNavigationProfile } from "../server/auth/accounts";
import type { AccountOverviewFacts } from "./account-overview";
import { accountSectionPath } from "./account-return";
import { accountShortcuts } from "./account-shortcuts";
import { type BusinessDetails, businessLocalTime, businessTimeLabel } from "./business-details";
import { type HoursSpan, spanLabel, weekSpans } from "./business-hours";
import { upcomingDay } from "./display-date";
import { type HomeCategory, homeCategories } from "./home";
import type { Locale } from "./i18n/locales";
import { bosnianForm, msg, type Translate, type Vars } from "./i18n/translate";
import { landingCategories } from "./landing";
import type { NextAppointment } from "./next-appointment";
import { type PackageId, packageFreeMonths, packageName } from "./packages";
import type { ReelAllowance } from "./reel-allowance";

/*
 * The signed-in web home (boards RacPocetna and RacPocetnaSvijetla, 2026-12-03, "pusti uživo"):
 * the pure rules behind its blocks. Every number, name and date on the page comes from the
 * database through these; whatever is missing gives the drawing's empty state, never a made-up
 * value. The home shows no price and nothing that implies charging.
 */

/**
 * A piece of a card's line: interface text to translate with its values, or the person's own
 * words (a business name, a service, a message), which are shown as they were written.
 */
export type HomePart = { text: string; vars?: Vars } | { raw: string };

/** The parts of a line in the reader's language, a dot between them. */
export function homeLine(parts: readonly HomePart[], t: Translate): string {
  return parts
    .map((part) => ("raw" in part ? part.raw : t(part.text, part.vars)))
    .filter(Boolean)
    .join(" · ");
}

/**
 * "Često traženo" under the search, as drawn. The label is translated; the search keeps the
 * Bosnian words, because the directory's names and categories are written in Bosnian.
 */
export const homeWebSearches = [
  { label: msg("Restorani"), query: "Restoran" },
  { label: msg("IT i marketing"), query: "IT i marketing" },
  { label: msg("Frizer"), query: "Frizer" },
  { label: msg("Hidžama"), query: "Hidžama" },
  { label: msg("Mesnica"), query: "Mesnica" },
] as const;

export function homeSearchHref(query: string, place = ""): string {
  return `/pretraga?${new URLSearchParams({ q: query, ...(place ? { mjesto: place } : {}) })}`;
}

/**
 * "Selam, Amra.": the first word of the account's name. The administration's own account is
 * no person, so it is greeted without a name.
 */
export function greetingName(
  name: string | null | undefined,
  administrationName: string,
): string | null {
  const trimmed = name?.trim() ?? "";
  if (!trimmed || trimmed === administrationName) return null;
  const first = trimmed.split(/\s+/)[0] ?? "";
  return first && first.length <= 40 ? first : null;
}

// ---------------------------------------------------------------------------------------------
// Kategorije
// ---------------------------------------------------------------------------------------------

/** Nine category tiles and "Sve kategorije" make the drawn grid of five by two. */
export const homeWebTileCount = 9;

export type HomeWebTile = HomeCategory & {
  count: number;
  /** No published business yet: the tile says "Još nema djelatnosti" instead of a count. */
  first: boolean;
};

/**
 * The main categories in the order the owner approved for the landing page's index (0076
 * tree). After the number of businesses a tile's place follows this order; a main category that
 * is not in it comes after them, by name.
 */
export const mainCategoryOrder: readonly string[] = landingCategories.names.map(
  (entry) => entry.name,
);

/**
 * The home's category grid: the main categories with the most published businesses first, then
 * the main categories in their approved order, nine in all. A tile without a business says
 * "Još nema djelatnosti". Without counts (the database is away) there are no tiles: a count is never
 * guessed. `total` is the number of main categories, for "Sve kategorije".
 */
export function homeWebCategoryTiles(
  categories: readonly {
    id: string;
    name: string;
    parentId: string | null;
    accommodation?: boolean;
  }[],
  counts: ReadonlyMap<string, number> | null | undefined,
  place = "",
): { tiles: HomeWebTile[]; total: number } {
  if (!counts) return { tiles: [], total: 0 };
  const main = homeCategories(categories, place);
  const rank = (label: string) => {
    const index = mainCategoryOrder.indexOf(label);
    return index < 0 ? Number.POSITIVE_INFINITY : index;
  };
  const tiles = main
    .map((category) => {
      const raw = counts.get(category.id) ?? 0;
      const count = Number.isSafeInteger(raw) && raw > 0 ? raw : 0;
      return { ...category, count, first: count === 0 };
    })
    .sort(
      (a, b) =>
        b.count - a.count || rank(a.label) - rank(b.label) || a.label.localeCompare(b.label, "bs"),
    )
    .slice(0, homeWebTileCount);
  return { tiles, total: main.length };
}

/** "22 kategorije" on the last tile: the Bosnian count form, each translation its own plural. */
export function categoryTotalText(total: number): HomePart {
  return {
    text: bosnianForm(
      total,
      msg("{count} kategorija"),
      msg("{count} kategorije"),
      msg("{count} kategorija"),
    ),
    vars: { count: total },
  };
}

/** A tile's quiet line: its real number of businesses, or "Još nema djelatnosti". */
export function tileCountText(tile: Pick<HomeWebTile, "count">): HomePart {
  if (tile.count < 1) return { text: msg("Još nema djelatnosti") };
  return { text: msg("{count} {count|djelatnost|djelatnosti}"), vars: { count: tile.count } };
}

// ---------------------------------------------------------------------------------------------
// Za tebe
// ---------------------------------------------------------------------------------------------

export type ForYouCard = {
  id: "appointments" | "messages" | "business" | "membership";
  icon: "calendar" | "message" | "shop" | "shield";
  label: string;
  title: HomePart[];
  line: HomePart[];
  link: { text: string; vars?: Vars; href: string };
  /** The icon sits on the accent: something of the person's own is there. */
  accent: boolean;
  /** Unread conversations, as a number beside the label. */
  badge: number | null;
  /** The membership card's title is the package's name; "Business" is the one word in gold. */
  packageId?: PackageId;
};

export type ForYouInput = {
  overview: AccountOverviewFacts;
  /** Upcoming appointments, stays and rentals the person asked for. */
  upcoming: number;
  /** Opens of the person's businesses this week (Monday to Sunday in Sarajevo). */
  weekViews: number;
  /** The newest unread conversation: who, and the last words; null when there is none. */
  latestUnread: { title: string; body: string } | null;
  /** Where the account stands with reels this period; null when it could not be read. */
  reels: ReelAllowance | null;
  playEdition: boolean;
  now: Date;
  locale: Locale;
};

/** "Sutra u 10:30" for a service or a rental, the arrival day for a stay. */
export function appointmentStart(
  appointment: NextAppointment,
  now: Date,
  locale: Locale,
): HomePart {
  // A stay keeps calendar dates: its arrival day is read as that date, whatever the zone.
  if (appointment.kind === "stay")
    return { raw: upcomingDay(`${appointment.startsAt}T12:00:00Z`, now, locale, "UTC") };
  const start = new Date(appointment.startsAt);
  const day = upcomingDay(start, now, locale, appointment.timezone);
  const local = businessLocalTime(appointment.timezone, start);
  return local
    ? { text: msg("{day} u {time}"), vars: { day, time: businessTimeLabel(local.minute) } }
    : { raw: day };
}

function appointmentsCard({ overview, upcoming, now, locale }: ForYouInput): ForYouCard {
  const next = overview.nextAppointment ?? null;
  if (!next)
    return {
      id: "appointments",
      icon: "calendar",
      label: msg("Moji termini"),
      title: [{ text: msg("Nemaš zakazanih termina") }],
      line: [{ text: msg("Kad zakažeš uslugu, termin stoji ovdje.") }],
      link: { text: msg("Pronađi uslugu"), href: "/pretraga" },
      accent: false,
      badge: null,
    };
  return {
    id: "appointments",
    icon: "calendar",
    label: msg("Moji termini"),
    title: [appointmentStart(next, now, locale), { raw: next.name }],
    line: [
      { raw: next.businessTitle },
      { text: next.status === "confirmed" ? msg("Potvrđen") : msg("Čeka potvrdu") },
    ],
    link: {
      text: msg("Svi termini ({count})"),
      vars: { count: Math.max(1, upcoming) },
      href: accountShortcuts.appointments,
    },
    accent: true,
    badge: null,
  };
}

function messagesCard({ overview, latestUnread }: ForYouInput): ForYouCard {
  const unread = overview.unreadThreads;
  const link = { text: msg("Otvori poruke"), href: accountSectionPath("messages") };
  if (unread < 1)
    return {
      id: "messages",
      icon: "message",
      label: msg("Poruke"),
      title: [{ text: msg("Nema novih poruka") }],
      line: [{ text: msg("Kad ti neko piše, poruka stoji ovdje.") }],
      link,
      accent: false,
      badge: null,
    };
  return {
    id: "messages",
    icon: "message",
    label: msg("Poruke"),
    title: [
      {
        text: bosnianForm(
          unread,
          msg("{count} nepročitan razgovor"),
          msg("{count} nepročitana razgovora"),
          msg("{count} nepročitanih razgovora"),
        ),
        vars: { count: unread },
      },
    ],
    line: latestUnread
      ? [
          {
            text: msg("{name}: „{text}“"),
            vars: { name: latestUnread.title, text: latestUnread.body },
          },
        ]
      : [],
    link,
    accent: true,
    badge: unread,
  };
}

const businessStatus = {
  published: msg("Objavljena"),
  pending: msg("Čeka odobrenje"),
  draft: msg("Nacrt"),
} as const;

/** "12 pregleda ove sedmice": only a real count above zero is ever shown. */
export function weekViewsText(views: number): HomePart {
  return {
    text: bosnianForm(
      views,
      msg("{count} pregled ove sedmice"),
      msg("{count} pregleda ove sedmice"),
      msg("{count} pregleda ove sedmice"),
    ),
    vars: { count: views },
  };
}

function businessCard({ overview, weekViews }: ForYouInput): ForYouCard {
  const list = overview.businessList;
  const total = Math.max(overview.businesses, list.length);
  const [first] = list;
  if (!first || total < 1)
    return {
      id: "business",
      icon: "shop",
      label: msg("Moja djelatnost"),
      title: [{ text: msg("Imaš djelatnost?") }],
      line: [{ text: msg("Objavi je na AhiBizzu, da te ljudi nađu.") }],
      link: { text: msg("Objavi djelatnost"), href: accountShortcuts.newBusiness },
      accent: false,
      badge: null,
    };
  const views = Number.isSafeInteger(weekViews) && weekViews > 0 ? weekViews : 0;
  const published = list.some((business) => business.status === "published");
  if (total === 1)
    return {
      id: "business",
      icon: "shop",
      label: msg("Moja djelatnost"),
      title: [{ raw: first.title }],
      line: [
        { text: businessStatus[first.status] },
        ...(first.status === "published" && views > 0 ? [weekViewsText(views)] : []),
      ],
      link: { text: msg("Uredi djelatnost"), href: accountShortcuts.businesses },
      accent: first.status === "published",
      badge: null,
    };
  return {
    id: "business",
    icon: "shop",
    label: msg("Moje djelatnosti"),
    title: [
      views > 0
        ? weekViewsText(views)
        : { text: msg("{count} {count|djelatnost|djelatnosti}"), vars: { count: total } },
    ],
    line: [{ text: msg("{name} i još {count}"), vars: { name: first.title, count: total - 1 } }],
    link: published
      ? { text: msg("Analitika"), href: "/nalog/analitika" }
      : { text: msg("Moje djelatnosti"), href: accountShortcuts.businesses },
    accent: published,
    badge: null,
  };
}

/**
 * The membership card: the recorded package's name and its own limits, never a price. Basic's
 * free first year is a membership term, so the Play edition leaves it out, as the join band did.
 * An account without a package (the administration's) gets no card.
 */
function membershipCard({ overview, reels, playEdition }: ForYouInput): ForYouCard | null {
  const held = overview.package;
  if (!held) return null;
  const line: HomePart[] = [];
  const limit = overview.businessLimit;
  if (limit === 1) line.push({ text: msg("Jedna djelatnost") });
  else if (limit !== null)
    line.push({
      text: msg("{count} od {limit} djelatnosti"),
      vars: { count: overview.businesses, limit },
    });
  if (held === "basic" && !playEdition && packageFreeMonths(held) === 12)
    line.push({ text: msg("prvih 12 mjeseci bez plaćanja") });
  if (overview.businesses > 0 && reels && reels.limit !== null && reels.package === held)
    line.push({
      // "od 1 reela", "od 3 reela", "od 7 reelova": the word follows the limit.
      text:
        reels.period === "day"
          ? bosnianForm(
              reels.limit,
              msg("{count} od {limit} reela danas"),
              msg("{count} od {limit} reela danas"),
              msg("{count} od {limit} reelova danas"),
            )
          : bosnianForm(
              reels.limit,
              msg("{count} od {limit} reela ove sedmice"),
              msg("{count} od {limit} reela ove sedmice"),
              msg("{count} od {limit} reelova ove sedmice"),
            ),
      vars: { count: Math.min(reels.used, reels.limit), limit: reels.limit },
    });
  return {
    id: "membership",
    icon: "shield",
    label: msg("Moja članarina"),
    title: [{ raw: packageName(held) }],
    line,
    link: { text: msg("Članska kartica"), href: "/nalog/kartica" },
    accent: false,
    badge: null,
    packageId: held,
  };
}

/** The cards of "Za tebe" in their drawn order; the membership card only with a package. */
export function forYouCards(input: ForYouInput): ForYouCard[] {
  return [
    appointmentsCard(input),
    messagesCard(input),
    businessCard(input),
    membershipCard(input),
  ].filter((card): card is ForYouCard => card !== null);
}

/** A guest keeps the public invitation. Member cards and reel invitations need a personal account. */
export function homeWebMemberSections(
  kind: AccountNavigationProfile["kind"] | "guest" | null,
  input: ForYouInput | null,
  reelCount: number,
) {
  const personal = kind === "personal" ? input : null;
  const business = personal?.overview.businessList.find((item) => item.status === "published");
  return {
    cards: personal ? forYouCards(personal) : [],
    showBusinessInvite: kind === "personal" || kind === "guest",
    reelBusiness: business?.title ?? null,
    reelPlan: reelsLayout(reelCount, Boolean(business)),
  };
}

// ---------------------------------------------------------------------------------------------
// Istaknuto
// ---------------------------------------------------------------------------------------------

/** The administration's choice holds at most three; the mosaic has no room for more. */
export const featuredTileLimit = 3;

export type FeaturedTile<Business> =
  | { kind: "featured"; business: Business }
  | { kind: "slot"; business: Business; time: string; startsAt: string };

/**
 * The "Istaknuto" block: the administration's choice in its order (home_featured, migration
 * 0075), and the free appointment today by the existing rule (home-free-slot.ts, which already
 * puts the chosen businesses last), in a place of its own while the choice leaves room. A slot
 * at a chosen business is not shown twice. With neither there is no block. `layout` is
 * "single" for one card (drawn with its details) and "mosaic" for two or three.
 */
export function featuredBlock<Business extends { id: string }>(
  featured: readonly Business[] | null | undefined,
  slot: { business: Business; time: string; startsAt: string } | null | undefined,
): {
  heading: "featured" | "slot" | null;
  layout: "single" | "mosaic" | null;
  tiles: FeaturedTile<Business>[];
} {
  const tiles: FeaturedTile<Business>[] = (featured ?? [])
    .slice(0, featuredTileLimit)
    .map((business) => ({ kind: "featured", business }));
  if (
    slot &&
    tiles.length < featuredTileLimit &&
    !tiles.some((tile) => tile.business.id === slot.business.id)
  )
    tiles.push({ kind: "slot", ...slot });
  if (!tiles.length) return { heading: null, layout: null, tiles };
  return {
    heading: tiles[0]?.kind === "featured" ? "featured" : "slot",
    layout: tiles.length === 1 ? "single" : "mosaic",
    tiles,
  };
}

/**
 * The opening hours in one line, only as far as they say it: "Svaki dan 09:00–23:00" when every
 * day keeps the same hours, otherwise today's on the business's own clock ("Danas 09:00–17:00",
 * "Danas zatvoreno"). Nothing when the business gave no hours.
 */
export function hoursLine(details: BusinessDetails | null | undefined, now: Date): HomePart | null {
  if (details?.hours?.length !== 7) return null;
  const week = weekSpans(details.hours);
  const label = (spans: readonly HoursSpan[]) => spans.map(spanLabel).join(", ");
  const monday = label(week[0] ?? []);
  if (monday && week.every((spans) => label(spans) === monday))
    return { text: msg("Svaki dan {hours}"), vars: { hours: monday } };
  const local = businessLocalTime(details.timezone, now);
  if (!local) return null;
  const today = label(week[local.weekday - 1] ?? []);
  return today
    ? { text: msg("Danas {hours}"), vars: { hours: today } }
    : { text: msg("Danas zatvoreno") };
}

// ---------------------------------------------------------------------------------------------
// U blizini
// ---------------------------------------------------------------------------------------------

/** How many of the nearest the card lists under its map. */
export const nearbyRows = 3;

/** The drawn stand-in for the map is laid out in this box and scaled whole into its place. */
export const sketchBox = { width: 440, height: 290 } as const;
const sketchCentre = { x: sketchBox.width / 2, y: sketchBox.height / 2 };
/** The farthest business stands this far from the middle; the dashed ring is drawn just outside. */
export const sketchReach = 105;
const pinGap = 30;

type Located = { id: string; latitude: number | null; longitude: number | null };

/**
 * Where the numbered businesses stand on the drawn stand-in while the map cannot show: the
 * person in the middle when the device gave a point (else the middle of the businesses), each
 * business in its true direction, the farthest at the edge of the ring. Two that would cover
 * each other step a little apart, so every number stays readable. The whole drawing always fits
 * its box: it is scaled, never cut.
 */
export function nearbySketch(
  rows: readonly Located[],
  point: { latitude: number; longitude: number } | null,
): {
  you: { x: number; y: number } | null;
  pins: { id: string; number: number; x: number; y: number }[];
} {
  const placed = rows
    .map((row, index) => ({ row, number: index + 1 }))
    .filter(
      (item): item is { row: Located & { latitude: number; longitude: number }; number: number } =>
        Number.isFinite(item.row.latitude) && Number.isFinite(item.row.longitude),
    );
  const centre =
    point ??
    (placed.length
      ? {
          latitude: placed.reduce((sum, item) => sum + item.row.latitude, 0) / placed.length,
          longitude: placed.reduce((sum, item) => sum + item.row.longitude, 0) / placed.length,
        }
      : null);
  if (!centre) return { you: null, pins: [] };
  const across = Math.cos((centre.latitude * Math.PI) / 180);
  const offsets = placed.map((item) => ({
    dx: (item.row.longitude - centre.longitude) * across,
    dy: item.row.latitude - centre.latitude,
  }));
  const reach = Math.max(0, ...offsets.map((offset) => Math.hypot(offset.dx, offset.dy)));
  const taken: { x: number; y: number }[] = point ? [{ ...sketchCentre }] : [];
  const pins = placed.map((item, index) => {
    const offset = offsets[index] ?? { dx: 0, dy: 0 };
    const spot =
      reach > 0
        ? {
            x: sketchCentre.x + (offset.dx / reach) * sketchReach,
            y: sketchCentre.y - (offset.dy / reach) * sketchReach,
          }
        : { ...sketchCentre };
    let at = spot;
    for (
      let turn = 0;
      turn < 12 && taken.some((other) => Math.hypot(other.x - at.x, other.y - at.y) < pinGap);
      turn++
    ) {
      const angle = -Math.PI / 4 + turn * 2.39996;
      const distance = pinGap * (1 + Math.floor(turn / 6) * 0.8);
      at = { x: spot.x + Math.cos(angle) * distance, y: spot.y + Math.sin(angle) * distance };
    }
    const x = Math.round(Math.min(sketchBox.width - 24, Math.max(24, at.x)));
    const y = Math.round(Math.min(sketchBox.height - 24, Math.max(24, at.y)));
    taken.push({ x, y });
    return { id: item.row.id, number: item.number, x, y };
  });
  return { you: point ? { ...sketchCentre } : null, pins };
}

// ---------------------------------------------------------------------------------------------
// Reels
// ---------------------------------------------------------------------------------------------

/** Five tiles in a row, as drawn. */
export const reelColumns = 5;

/**
 * Which reels stand in the row and whether the invitation to business owners joins them: only
 * an owner is invited, and only while reels are few, in the columns the reels leave free.
 * Without reels and without a business the block is left out.
 */
export function reelsLayout(
  reels: number,
  owner: boolean,
): { shown: number; invite: boolean; inviteSpan: number; visible: boolean } {
  const count = Math.max(0, Math.min(reels, reelColumns));
  const invite = owner && count <= reelColumns - 2;
  return {
    shown: count,
    invite,
    inviteSpan: invite ? reelColumns - count : 0,
    visible: count > 0 || invite,
  };
}

/** How long ago a reel came out, in the words the reels already use ("prije 3 h", "upravo"). */
export function reelAge(publishedAt: string | null, now: Date): HomePart | null {
  const at = publishedAt ? Date.parse(publishedAt) : Number.NaN;
  if (!Number.isFinite(at) || !Number.isFinite(now.getTime())) return null;
  const hours = Math.floor((now.getTime() - at) / 3_600_000);
  if (hours < 1) return { text: msg("upravo") };
  return { text: msg("prije {n} h"), vars: { n: hours } };
}

// ---------------------------------------------------------------------------------------------
// Novo na AhiBizzu
// ---------------------------------------------------------------------------------------------

/** A business published this many days ago or less carries "Novo". */
export const newBusinessDays = 7;

/** Whether a published business is still new; a business with no date is not. */
export function isNewBusiness(publishedAt: string | null | undefined, now: Date): boolean {
  const at = publishedAt ? Date.parse(publishedAt) : Number.NaN;
  if (!Number.isFinite(at) || !Number.isFinite(now.getTime())) return false;
  const age = now.getTime() - at;
  return age >= 0 && age <= newBusinessDays * 86_400_000;
}

/**
 * "Novo na AhiBizzu": while there are three or fewer, they stand beside the invitation to bring
 * another business (the drawing's first state, with its quiet note under them); with more the
 * block is the grid of the newest six.
 */
export function newestLayout(count: number): "young" | "grown" {
  return count > 3 ? "grown" : "young";
}

/** "Pozovi djelatnost" shares the registration page; nothing is sent from AhiBizz itself. */
export function invitationLink(origin: string): string {
  return `${origin.replace(/\/+$/, "")}/registracija`;
}

// ---------------------------------------------------------------------------------------------
// AHI
// ---------------------------------------------------------------------------------------------

export type AhiCard = {
  id: "community" | "investment";
  href: "/zajednica" | "/investment";
  icon: "people" | "chart";
  eyebrow: string;
  title: string;
  text: string;
  soon: boolean;
};

/**
 * The two calm cards at the foot of the home. "/zajednica" and "/investment" do not exist in the
 * Play edition (next.config.ts), so there neither card is shown.
 */
export function ahiCards(playEdition: boolean): AhiCard[] {
  if (playEdition) return [];
  return [
    {
      id: "community",
      href: "/zajednica",
      icon: "people",
      eyebrow: msg("AHI zajednica"),
      title: msg("Zajednica muslimanskih djelatnosti"),
      text: msg("Projekti, članovi i objave na jednom mjestu."),
      soon: false,
    },
    {
      id: "investment",
      href: "/investment",
      icon: "chart",
      eyebrow: msg("AHI Investment"),
      title: msg("Sedam modela finansiranja"),
      text: msg(
        "Mudaraba, Mušaraka, Murabaha i drugi. Prijava investitora, bez novca kroz aplikaciju.",
      ),
      soon: false,
    },
  ];
}
