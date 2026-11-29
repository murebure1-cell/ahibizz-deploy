import {
  type InvestorApplicationInput,
  investorFields,
  readInvestorApplication,
} from "../lib/investment";
import { readAuthConfiguration } from "./auth/config";
import { authIpAddressHeaders } from "./auth/ingress";
import { readFlatJson } from "./flat-json";
import { getInvestorApplications, type InvestorSubmission } from "./investment/applications";

type Submit = (
  input: InvestorApplicationInput,
  sender?: string | null,
) => Promise<InvestorSubmission>;

const reply = (body: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });

class Refused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

/**
 * The investor's application, from the form on /investment.
 *
 * POST /api/investment/applications
 *   {"name": "…", "email": "…", "phone": "…", "town": "…", "amount": "10k_to_50k",
 *    "models": ["mudaraba", "murabaha"], "consent": true}
 *   → { sent: true }
 *
 * Open to everyone, signed in or not, so it reads no session. It comes from this site only (the
 * exact origin), as a small JSON object with these fields and no others. Every field is checked
 * again here; a refused one is named in `fields` so the form can point at it. A repeated send
 * from the same address shortly after answers `sent` and stores nothing. Too many sends answer
 * 429 with the wait: RATE_LIMITED for the sender's own bound, APPLICATIONS_FULL when the day's
 * ceiling for everyone is reached. Nothing a person wrote is logged, and no e-mail is sent.
 *
 * `sender` names the client only where the ingress guard is trusted to (off today); the value
 * is used for one more attempt key and nothing else.
 */
export function createInvestorApplicationHandler(options: {
  baseURL: () => string | null;
  submit: () => Submit | null;
  sender?: (request: Request) => string | null;
}) {
  return async function investorApplication(request: Request): Promise<Response> {
    try {
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      const base = options.baseURL();
      const submit = options.submit();
      if (!base || !submit) return reply({ code: "UNAVAILABLE" }, 503);
      if (new URL(request.url).search) return reply({ code: "INVALID_REQUEST" }, 400);
      if (request.headers.get("origin") !== new URL(base).origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const payload = await readFlatJson(
        request,
        () => {
          throw new Refused(400, "INVALID_REQUEST");
        },
        () => {
          throw new Refused(413, "REQUEST_TOO_LARGE");
        },
      );
      if (
        !payload ||
        typeof payload !== "object" ||
        Array.isArray(payload) ||
        Object.keys(payload).some((key) => !investorFields.includes(key))
      )
        return reply({ code: "INVALID_REQUEST" }, 400);
      const read = readInvestorApplication(payload);
      if (!read.ok) return reply({ code: "INVALID_FIELDS", fields: read.fields }, 422);
      const result = await submit(read.value, options.sender?.(request) ?? null);
      if (!result.sent) {
        const code = result.bound === "everyone" ? "APPLICATIONS_FULL" : "RATE_LIMITED";
        return reply({ code }, 429, { "Retry-After": String(result.retryAfter) });
      }
      return reply({ sent: true });
    } catch (error) {
      if (error instanceof Refused) return reply({ code: error.code }, error.status);
      // Whatever went wrong, the answer names no detail and nothing is written to a log.
      return reply({ code: "UNAVAILABLE" }, 503);
    }
  };
}

export const handleInvestorApplication = createInvestorApplicationHandler({
  baseURL: () => readAuthConfiguration()?.baseURL ?? null,
  submit: () => {
    const service = getInvestorApplications();
    return service ? service.submit.bind(service) : null;
  },
  sender: (request) => {
    const [header] = authIpAddressHeaders(readAuthConfiguration()?.ingress);
    return header ? request.headers.get(header) : null;
  },
});
