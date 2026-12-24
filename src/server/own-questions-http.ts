import {
  type OwnRequestOptions,
  openOwnRequest,
  ownFailure,
  ownReply,
} from "./account-own-request";
import { getAuthService, readAuthConfiguration } from "./auth/service";
import { getSupportRequests } from "./support-requests";

type Service = Pick<NonNullable<ReturnType<typeof getSupportRequests>>, "own">;

/**
 * "Moja pitanja" as JSON, for the native app: what /nalog/pitanja shows, newest first.
 *
 * GET /api/account/questions → { questions: [{ id, reference, details, answer, askedAt, closedAt }] }
 */
export function createOwnQuestionsHandler(
  options: OwnRequestOptions & { service: () => Service | null },
) {
  return async function ownQuestions(request: Request): Promise<Response> {
    try {
      const opened = await openOwnRequest(request, options);
      if (opened instanceof Response) return opened;
      if (opened.change) return ownReply({ code: "METHOD_NOT_ALLOWED" }, 405);
      const service = options.service();
      if (!service) return ownReply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
      return ownReply({ questions: await service.own(request.headers) });
    } catch (error) {
      return ownFailure(error);
    }
  };
}

export const handleOwnQuestionsRequest = createOwnQuestionsHandler({
  auth: getAuthService,
  baseURL: () => readAuthConfiguration()?.baseURL ?? null,
  service: getSupportRequests,
});
