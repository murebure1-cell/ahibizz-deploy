import {
  type PublicBusinessView,
  paidPackage,
  publicBusinessImages,
} from "../../lib/public-business";
import type { DirectoryCategory, PublicDirectoryBusiness } from "./types";

export function publicBusinessView(
  business: PublicDirectoryBusiness,
  categories: DirectoryCategory[],
): PublicBusinessView {
  const otherKinds = (business.extraSubcategoryIds ?? []).flatMap((id) => {
    const name = categories.find((item) => item.id === id)?.name;
    return name ? [{ id, name }] : [];
  });
  return {
    id: business.id,
    title: business.title,
    categoryName: categories.find((item) => item.id === business.categoryId)?.name ?? null,
    subcategoryName: categories.find((item) => item.id === business.subcategoryId)?.name ?? null,
    ...(otherKinds.length ? { subcategoryId: business.subcategoryId, otherKinds } : {}),
    description: business.description,
    contactEmail: business.contactEmail,
    contactPhone: business.contactPhone,
    websiteUrl: business.websiteUrl,
    addressLine: business.addressLine,
    city: business.city,
    countryCode: business.countryCode,
    latitude: business.latitude,
    longitude: business.longitude,
    verified: business.verified,
    featured: business.featured === true,
    localFeatured: business.localFeatured === true,
    ...(business.sponsored === true ? { sponsored: true } : {}),
    ...(paidPackage(business.ownerPackage) ? { package: paidPackage(business.ownerPackage) } : {}),
    ...(business.sisterLed === true ? { sisterLed: true } : {}),
    ...(business.womenOnlyService === true ? { womenOnlyService: true } : {}),
    ...(business.bookable === true ? { bookable: true } : {}),
    details: business.details ?? null,
    reviews: business.reviews ?? { count: 0, sum: 0 },
    ...publicBusinessImages(business.id, business.media),
  };
}
