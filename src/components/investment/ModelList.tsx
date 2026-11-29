import type { Translate } from "../../lib/i18n/translate";
import { investmentModels } from "../../lib/investment";
import styles from "./model-list.module.css";

/**
 * The seven models as one card of rows: the name and its one line. `wide` sets the two side by
 * side on a wide screen, as drawn on the web; without it the line stands under the name, as on
 * the phone.
 */
export function ModelList({ t, wide = false }: { t: Translate; wide?: boolean }) {
  return (
    <dl className={styles.list} data-wide={wide ? "" : undefined}>
      {investmentModels.map((model) => (
        <div key={model.id}>
          <dt>{t(model.name)}</dt>
          <dd>{t(model.text)}</dd>
        </div>
      ))}
    </dl>
  );
}
