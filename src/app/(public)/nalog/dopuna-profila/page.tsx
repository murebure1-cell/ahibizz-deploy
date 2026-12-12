import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ProfileCompletion } from "../../../../components/account/ProfileCompletion";
import { profileCompletionPath } from "../../../../lib/profile-completion";
import { getAuthService } from "../../../../server/auth/service";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Dopuni profil", {
  robots: { index: false, follow: false },
});

/** "Dopuni profil": "O meni", the city and the skills in short steps, with a review at the end. */
export default async function ProfileCompletionPage() {
  await requireOpen();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent(profileCompletionPath)}`);
  return <ProfileCompletion accountId={session.user.id} />;
}
