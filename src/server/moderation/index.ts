import { readAuthConfiguration } from "../auth/config";
import { getAuthDatabasePool, getAuthService } from "../auth/service";
import { createReviewReports, type ReviewReports } from "../reviews/reports";
import { createInspectionService, type InspectionService } from "./inspection";
import { createOwnWarnings, type OwnWarnings } from "./own";
import { type BusinessReports, createBusinessReports } from "./reports";
import { createModerationService, type ModerationService } from "./service";

export type ModerationServices = {
  admin: ModerationService;
  inspection: InspectionService;
  own: OwnWarnings;
  reports: BusinessReports;
  /** Owners' reports of reviews and the administration's decisions (slice 4). */
  reviewReports: ReviewReports;
};
let services: ModerationServices | undefined;
export function getModerationServices(): ModerationServices | null {
  if (services) return services;
  const auth = getAuthService(),
    pool = getAuthDatabasePool(),
    secret = readAuthConfiguration()?.secret;
  if (!auth || !pool || !secret) return null;
  services = {
    admin: createModerationService(auth, pool),
    inspection: createInspectionService(auth, pool),
    own: createOwnWarnings(auth, pool),
    reports: createBusinessReports(auth, pool, { secret }),
    reviewReports: createReviewReports(auth, pool),
  };
  return services;
}
