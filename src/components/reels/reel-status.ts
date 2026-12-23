import { msg } from "../../lib/i18n/translate";
import type { ReelStatus } from "../../lib/reels";

/** Where an own reel stands, in its owner's words. */
export const reelStatusNames: Record<ReelStatus, string> = {
  uploading: msg("Prijenos nije završen"),
  pending: msg("Na pregledu"),
  published: msg("Objavljeno"),
  rejected: msg("Vraćeno"),
  withdrawn: msg("Povučeno"),
  expired: msg("Isteklo (24 h)"),
  removed: msg("Uklonio moderator"),
};
