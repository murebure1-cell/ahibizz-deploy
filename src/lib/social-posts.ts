/**
 * Posts for AhiBizz's Facebook and Instagram (migration 0087, owner's decisions of 2026-12-07):
 * Startup one a month, Business four, per account; Basic none. The short video for Business is
 * made by hand for now and is not counted here.
 */
export type SocialPost = {
  id: string;
  businessId: string;
  business: string;
  owner: string;
  body: string;
  status: "waiting" | "approved" | "refused" | "published";
  link: string | null;
  createdAt: string;
  publishedAt: string | null;
  /** The business's own picture (cover, else the first gallery picture, else the logo). */
  image: string | null;
};

export const marketingPath = "/nalog/marketing";
export const socialPostsAdminPath = "/administracija/objave";

export function socialPostLimit(packageId: string | undefined): number {
  return packageId === "business" ? 4 : packageId === "startup" ? 1 : 0;
}
