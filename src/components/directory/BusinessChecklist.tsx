import { businessGapLabel, completenessOfBusiness } from "../../lib/business-completeness";
import type { DirectoryBusiness } from "../../server/directory/types";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./business-checklist.module.css";

/**
 * "Šta još treba dopuniti": what a business that people can already see still lacks, as a
 * checklist on the business. It stays until nothing is left and then is not drawn at all. The
 * list is `missingBusinessParts`, the same one the e-mail to a pre-registered person carries.
 * A draft is left to the publishing steps; this is for a business in review or published.
 */
export function BusinessChecklist({
  business,
  categories,
}: {
  business: DirectoryBusiness;
  categories: readonly { id: string; parentId: string | null }[];
}) {
  const t = useT();
  if (business.status !== "published" && business.status !== "pending") return null;
  const gaps = completenessOfBusiness(business, categories);
  if (gaps.length === 0) return null;
  return (
    <div className={styles.checklist}>
      <h3>
        <Icon name="info" aria-hidden="true" />
        {t("Šta još treba dopuniti")}
      </h3>
      <p>
        {business.status === "pending"
          ? t("Dok čeka pregled, dopuni još ovo da profil bude potpun kad izađe.")
          : t("Profil je vidljiv, ali još nije potpun. Podsjećamo te dok ne dopuniš sve.")}
      </p>
      <ul>
        {gaps.map((gap) => (
          <li key={gap}>{t(businessGapLabel[gap])}</li>
        ))}
      </ul>
    </div>
  );
}
