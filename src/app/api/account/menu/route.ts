import { ownImageUrl } from "../../../../lib/people";
import { AccountAccessError, getAccountService } from "../../../../server/auth/accounts";
export const dynamic = "force-dynamic";
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(request: Request) {
  const service = getAccountService();
  if (!service) return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
  try {
    const { profile, kind, inspector, founder, photoVersion } = await service.readNavigation(
      request.headers,
    );
    return reply({
      account: {
        id: profile.id,
        name: profile.name,
        role: profile.role,
        approval: profile.approval,
        emailVerified: profile.emailVerified,
        appearance: profile.appearance,
        administration: kind === "administration",
        // Presentation only: /inspekcija and its API decide for themselves.
        inspector: inspector && kind === "personal",
        founder: founder && kind === "personal",
        photo: ownImageUrl(profile.id, "photo", photoVersion),
      },
    });
  } catch (e) {
    // A guest is an ordinary answer for the header, not an error in every guest's console.
    if (e instanceof AccountAccessError && e.status === 401) return reply({ account: null });
    return e instanceof AccountAccessError
      ? reply({ code: e.code }, e.status)
      : reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
  }
}
