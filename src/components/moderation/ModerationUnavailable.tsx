import { getTranslator } from "../../server/i18n";
import { AdminScreen } from "../admin/AdminScreen";
import investor from "../admin/investor-applications.module.css";

/**
 * A moderation screen that could not be read: what is missing is said as missing (404), and
 * anything else as not available now, never as gone.
 */
export async function ModerationUnavailable({
  title,
  backHref,
  backLabel = "Nazad",
  missing,
  status,
}: {
  title: string;
  backHref: string;
  /** The screen the way back leads to, as a Bosnian source text. */
  backLabel?: string;
  /** What the page says when the thing it shows does not exist. */
  missing: string;
  status: number;
}) {
  const t = await getTranslator();
  return (
    <AdminScreen title={t(title)} back={{ href: backHref, label: t(backLabel) }}>
      <p className={investor.notice} data-bad="" role="alert">
        {status === 404
          ? t(missing)
          : t("Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
      </p>
    </AdminScreen>
  );
}
