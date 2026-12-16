import { msg } from "../../lib/i18n/translate";

/** The state of a rental or stay request, as the customer and the owner read it. */
export const offerStatuses = {
  requested: msg("Čeka potvrdu"),
  confirmed: msg("Potvrđeno"),
  declined: msg("Odbijeno"),
  cancelled: msg("Otkazano"),
};
