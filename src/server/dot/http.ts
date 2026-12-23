import type { Pool } from "pg";
import { dotQuestionMax } from "../../lib/home-dot";
import {
  type OwnRequestOptions,
  onlyKey,
  openOwnRequest,
  ownFailure,
  ownReply,
  readOwnChange,
} from "../account-own-request";
import { accountTransaction, createAccountAccess } from "../auth/accounts";
import { countAttempt, readAttempts } from "../auth/attempt-limit";
import { getAuthDatabasePool, getAuthService, readAuthConfiguration } from "../auth/service";
import { askDotModel, type DotModelAnswer, dotConfigured } from "./model";

/** Each question costs money: this many a day for one account. */
const dailyQuestions = { windowSeconds: 24 * 60 * 60, max: 30 };

/**
 * The account's questions in its current window (24 hours from the first one), for the line
 * "27 pitanja danas" in the app. A refused question is counted too, so `asked` stops at the limit.
 */
export async function dotQuestionsToday(
  db: Parameters<typeof readAttempts>[0],
  accountId: string,
  now?: () => number,
) {
  const { used, resetAfter } = await readAttempts(db, `dot:${accountId}`, dailyQuestions, now);
  return {
    asked: used,
    limit: dailyQuestions.max,
    remaining: dailyQuestions.max - used,
    resetAfterSeconds: resetAfter,
  };
}

/** The one question a request carries, or null. */
export function readDotQuestion(payload: unknown): string | null {
  const [key, value] = onlyKey(payload) ?? [];
  if (key !== "question" || typeof value !== "string") return null;
  const question = value.replace(/\s+/g, " ").trim();
  return question && question.length <= dotQuestionMax ? question : null;
}

/**
 * POST /api/dot {"question": "…"} → { answer, topic, search }
 * GET /api/dot → { asked, limit, remaining, resetAfterSeconds } (the person's own count)
 *
 * From this site, as JSON, by an approved signed-in person, thirty times a day. Only the question
 * leaves the server; nothing about the person goes with it. Without a key Dot is "not available"
 * and the screen keeps its own answer.
 */
export function createDotHandler(
  options: OwnRequestOptions & {
    pool: () => Pool | null;
    configured: () => boolean;
    ask: (question: string) => Promise<DotModelAnswer | null>;
  },
) {
  return async function dot(request: Request): Promise<Response> {
    try {
      const pool = options.pool();
      if (!pool || !options.configured()) return ownReply({ code: "DOT_UNAVAILABLE" }, 503);
      const opened = await openOwnRequest(request, options);
      if (opened instanceof Response) return opened;
      const question = opened.change ? readDotQuestion(await readOwnChange(request)) : null;
      if (opened.change && !question) return ownReply({ code: "INVALID_REQUEST" }, 400);
      const access = createAccountAccess(opened.auth);
      const signed = await access.session(request.headers);
      const actor = await accountTransaction(pool, (db) =>
        access.authority(db, signed, false, "read"),
      );
      if (!question) return ownReply(await dotQuestionsToday(pool, actor.id));
      const limit = await countAttempt(pool, `dot:${actor.id}`, dailyQuestions);
      if (!limit.allowed) return ownReply({ code: "TOO_MANY_QUESTIONS" }, 429);
      let answer: DotModelAnswer | null = null;
      try {
        answer = await options.ask(question);
      } catch (error) {
        // The status or the error's name only: never the question, never the key.
        console.error(
          `AhiDot could not ask the model: ${(error as { status?: number })?.status ?? (error as Error)?.name}`,
        );
        return ownReply({ code: "DOT_UNAVAILABLE" }, 503);
      }
      return answer ? ownReply(answer) : ownReply({ code: "NO_ANSWER" }, 422);
    } catch (error) {
      return ownFailure(error);
    }
  };
}

export const handleDotRequest = createDotHandler({
  auth: getAuthService,
  baseURL: () => readAuthConfiguration()?.baseURL ?? null,
  pool: getAuthDatabasePool,
  configured: dotConfigured,
  ask: askDotModel,
});
