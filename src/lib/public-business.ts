import type { BusinessDetails } from "./business-details";
import { initialLocationPoint } from "./business-location";
import {
  type BusinessMediaAsset,
  type BusinessMediaSummary,
  businessMediaUrl,
  readBusinessMediaSummary,
} from "./business-media";
import type { Locale } from "./i18n/locales";
import { bosnian, msg, type Translate } from "./i18n/translate";
import { countryLabel } from "./people";
import type { ReviewSummary } from "./reviews";

export type PublicBusinessView = {
  details?: BusinessDetails | null;
  reviews?: ReviewSummary;
  id: string;
  title: string;
  categoryName: string | null;
  subcategoryName: string | null;
  /** The main subcategory's id and the others the owner chose, in order (0089). */
  subcategoryId?: string | null;
  otherKinds?: { id: string; name: string }[];
  description: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  websiteUrl: string | null;
  addressLine: string | null;
  city: string | null;
  countryCode: string | null;
  latitude: number | null;
  longitude: number | null;
  verified: boolean;
  localFeatured?: boolean;
  featured?: boolean;
  /** A paid place orders it first here; the card says "Sponzorisano". Never a verification. */
  sponsored?: boolean;
  /** The owner's paid package: a mark on the card, never a verification. */
  package?: "startup" | "business";
  /** "Vodi sestra": the owner's own statement, shown as its own pill. */
  sisterLed?: boolean;
  /** "Usluga samo za žene": the owner's own statement, shown as quiet text, never a badge. */
  womenOnlyService?: boolean;
  /** Takes appointments now, so a home card offers "Zakaži"; only the home rows read it. */
  bookable?: boolean;
  image?: { src: string; alt: string };
  gallery?: { src: string; alt: string }[];
  logo?: { src: string; alt: string };
};

/** Only a paid package is shown; anything else leaves the card plain. */
export function paidPackage(value: unknown): "startup" | "business" | undefined {
  return value === "startup" || value === "business" ? value : undefined;
}

export function publicBusinessImages(
  businessId: string,
  summary: BusinessMediaSummary | undefined,
  imageUrl: (id: string, asset: BusinessMediaAsset) => string | null = businessMediaUrl,
): Pick<PublicBusinessView, "image" | "logo" | "gallery"> {
  if (!summary) return {};
  try {
    const media = readBusinessMediaSummary(summary),
      cover = media.cover ? imageUrl(businessId, media.cover) : null,
      logo = media.logo ? imageUrl(businessId, media.logo) : null;
    return {
      ...(cover ? { image: { src: cover, alt: msg("Naslovna fotografija djelatnosti") } } : {}),
      ...(logo ? { logo: { src: logo, alt: msg("Logo djelatnosti") } } : {}),
      gallery: media.gallery.flatMap((asset, index) => {
        const src = imageUrl(businessId, asset);
        return src ? [{ src, alt: `Fotografija djelatnosti ${index + 1}` }] : [];
      }),
    };
  } catch {
    return {};
  }
}
export function safeBusinessImage(
  image: { src: string; alt: string } | undefined,
  preview = false,
): { src: string; alt: string } | undefined {
  if (
    !image ||
    typeof image.src !== "string" ||
    typeof image.alt !== "string" ||
    image.src.includes("\\") ||
    [...image.src].some((c) => c.charCodeAt(0) <= 32)
  )
    return undefined;
  const publicPath =
    /^\/api\/business-media\/public\/[A-Za-z0-9_-]{1,128}\/(?:logo|cover|gallery)\/[0-8]\?v=[1-9]\d{0,9}$/.test(
      image.src,
    );
  // An owner previewing a draft sees their own photographs, which are not public yet.
  const ownPath =
    preview &&
    /^\/api\/business-media\/mine\/[A-Za-z0-9_-]{1,128}\/(?:logo|cover|gallery)\/[0-8]\?v=[1-9]\d{0,9}$/.test(
      image.src,
    );
  if (
    publicPath ||
    ownPath ||
    (preview && image.src.startsWith("/preview/") && !image.src.includes(".."))
  )
    return image;
  if (preview && image.src.startsWith("blob:") && typeof window !== "undefined") {
    try {
      if (new URL(image.src).origin === window.location.origin) return image;
    } catch {}
  }
  return undefined;
}

export function businessContactLinks(business: PublicBusinessView) {
  const rawPhone = business.contactPhone?.trim() ?? "";
  const normalizedPhone = rawPhone.replace(/[ ()/.-]/g, "");
  const phone =
    /^[+0-9][0-9 ()/.-]{3,39}$/.test(rawPhone) && /^\+?\d{4,15}$/.test(normalizedPhone)
      ? `tel:${normalizedPhone}`
      : null;
  const rawEmail = business.contactEmail?.trim() ?? "";
  const email =
    rawEmail.length <= 254 && /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(rawEmail)
      ? `mailto:${encodeURIComponent(rawEmail)}`
      : null;
  let website: string | null = null;
  if (
    business.websiteUrl &&
    !Array.from(business.websiteUrl).some(
      (character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127,
    )
  ) {
    try {
      const url = new URL(business.websiteUrl);
      if (url.protocol === "https:" && url.hostname && !url.username && !url.password)
        website = url.href;
    } catch {
      /* Invalid optional links are omitted. */
    }
  }
  return { phone, email, website };
}

export function publicBusinessPoint(business: PublicBusinessView) {
  return initialLocationPoint(business.latitude, business.longitude);
}

export function businessLocationLabel(
  business: PublicBusinessView,
  locale: Locale = "bs",
  t: Translate = bosnian,
): string {
  // The country is named by countryLabel: in Bosnian from the app's own list, never from the
  // runtime's region names. The cards and the profile are drawn on the server and again in the
  // browser, and a browser without Bosnian region names (Chromium) wrote "Bosnia & Herzegovina"
  // where the server wrote "Bosna i Hercegovina", so React redrew the page (2026-12-11).
  const code = business.countryCode?.trim().toUpperCase() ?? "";
  const country = /^[A-Z]{2}$/.test(code) ? countryLabel(code, locale) : "";
  const values = [business.addressLine?.trim(), business.city?.trim(), country].filter(
    (item): item is string => Boolean(item),
  );
  const unique = [
    ...new Map(values.map((value) => [value.toLocaleLowerCase("bs"), value])).values(),
  ];
  return unique.join(", ") || t(msg("Lokacija nije unesena."));
}

export function businessDirections(business: PublicBusinessView, mode: "driving" | "walking") {
  const point = publicBusinessPoint(business);
  if (!point || !["driving", "walking"].includes(mode)) return null;
  const parameters = new URLSearchParams({
    api: "1",
    destination: `${point.latitude},${point.longitude}`,
    travelmode: mode,
  });
  return `https://www.google.com/maps/dir/?${parameters}`;
}

/** Groups a Bosnian number for reading (+387 61 938 694); other numbers are shown as entered. */
export function displayPhone(value: string | null | undefined) {
  const raw = value?.trim() ?? "";
  const local = /^(?:\+387|00387|0)(\d{8,9})$/.exec(raw.replace(/[\s\-/().]/g, ""))?.[1];
  if (!local) return raw;
  return `+387 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`;
}

/** A business picture's address with a smaller copy asked for (business-media-http.ts). */
export function sizedBusinessImage(src: string, width: 160 | 480 | 960): string {
  return src.startsWith("/api/business-media/") ? `${src}&w=${width}` : src;
}
