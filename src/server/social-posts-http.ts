import {
  type OwnRequestOptions,
  openOwnRequest,
  ownFailure,
  ownReply,
  readOwnChange,
} from "./account-own-request";
import { getAuthService, readAuthConfiguration } from "./auth/service";
import { getSocialPosts } from "./social-posts";

type Service = Pick<NonNullable<ReturnType<typeof getSocialPosts>>, "own" | "decide">;

/**
 * "Marketing" as JSON, for the native app: the owner's posts and the decision on a waiting one.
 *
 * GET  /api/account/marketing → { accountId, perMonth, posts }
 * POST /api/account/marketing {"id": "<uuid>", "approve": true, "text": "…"} → { decided: true }
 * POST /api/account/marketing {"id": "<uuid>", "approve": false} → { decided: true }
 *
 * The service checks the id and the text (400 INVALID_POST). A post that is another account's,
 * unknown or already decided is 409 POST_DECIDED alike.
 */
export function createSocialPostsHandler(
  options: OwnRequestOptions & { service: () => Service | null },
) {
  return async function socialPosts(request: Request): Promise<Response> {
    try {
      const opened = await openOwnRequest(request, options);
      if (opened instanceof Response) return opened;
      const service = options.service();
      if (!service) return ownReply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
      if (!opened.change) return ownReply(await service.own(request.headers));
      const payload = await readOwnChange(request);
      if (!payload || typeof payload !== "object" || Array.isArray(payload))
        return ownReply({ code: "INVALID_REQUEST" }, 400);
      const body = payload as Record<string, unknown>;
      if (
        typeof body.approve !== "boolean" ||
        Object.keys(body).sort().join(",") !== (body.approve ? "approve,id,text" : "approve,id")
      )
        return ownReply({ code: "INVALID_REQUEST" }, 400);
      await service.decide(request.headers, body.id, body.approve, body.text);
      return ownReply({ decided: true });
    } catch (error) {
      return ownFailure(error);
    }
  };
}

export const handleSocialPostsRequest = createSocialPostsHandler({
  auth: getAuthService,
  baseURL: () => readAuthConfiguration()?.baseURL ?? null,
  service: getSocialPosts,
});
