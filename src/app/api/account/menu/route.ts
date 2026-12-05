import { AccountAccessError, getAccountService } from "../../../../server/auth/accounts";
export const dynamic = "force-dynamic";
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(request: Request) {
  const service = getAccountService();
  if (!service) return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
  try {
    const { profile, kind } = await service.readNavigation(request.headers);
    return reply({
      account: {
        id: profile.id,
        name: profile.name,
        role: profile.role,
        approval: profile.approval,
        emailVerified: profile.emailVerified,
        appearance: profile.appearance,
        administration: kind === "administration",
      },
    });
  } catch (e) {
    return e instanceof AccountAccessError
      ? reply({ code: e.code }, e.status)
      : reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
  }
}
