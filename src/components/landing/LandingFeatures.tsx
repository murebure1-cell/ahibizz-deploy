import { IS_PLAY_EDITION } from "../../lib/distribution";
import { landingSections } from "../../lib/landing";
import type { FeatureItem } from "../../lib/landing-tour";
import { landingFeatureGroups } from "../../lib/landing-tour";
import { getLandingTranslator } from "../../server/landing-content";
import { FeatureTabs } from "./FeatureTabs";
import shared from "./landing.module.css";

/**
 * "Mogućnosti" in the fifth version (prototype "Web i ulaz", mogucnosti): the heading and its
 * lead, then the four groups as tabs with a sliding line and the chosen group's items in a grid
 * of icons. Only the "Zajednica" group links, and only to parts further down this page: every
 * page behind them is closed until the opening. AHI zajednica is left out of the Play edition.
 */
export async function LandingFeatures() {
  const t = await getLandingTranslator();
  const tabs = landingFeatureGroups.groups.map((group) => ({
    title: t(group.title),
    text: t(group.text),
    items: (group.items as readonly FeatureItem[])
      .filter((item) => !(item.webOnly && IS_PLAY_EDITION))
      .map((item) => ({
        icon: item.icon,
        title: t(item.title),
        text: t(item.text),
        anchor: item.anchor,
      })),
  }));
  const titleId = `${landingSections.features}-naslov`;
  return (
    <section className={shared.section} id={landingSections.features} aria-labelledby={titleId}>
      <div className={shared.wrap}>
        <div className={shared.rowHead}>
          <div>
            <h2 id={titleId}>{t(landingFeatureGroups.title)}</h2>
            <p>{t(landingFeatureGroups.lead)}</p>
          </div>
        </div>
        <FeatureTabs label={t("Mogućnosti")} tabs={tabs} />
      </div>
    </section>
  );
}
