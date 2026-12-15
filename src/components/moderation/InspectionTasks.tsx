import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  findingKinds,
  type InspectionTask,
  inspectionTaskPath,
  moderationRules,
} from "../../lib/moderation";
import { getLocale, getTranslator } from "../../server/i18n";
import { Icon } from "../Icon";
import { Row, RowGroup, RowPill, rowStyles, ScreenBar } from "../ui/Rows";
import styles from "./moderation.module.css";

export const taskStates = {
  assigned: msg("Čeka nalaz"),
  reported: msg("Nalaz poslan"),
  warned: msg("Opomena data"),
  closed: msg("Zatvoreno"),
} as const;

/** The mark at the head of every inspector's screen, as drawn. */
export async function InspectorBadge() {
  const t = await getTranslator();
  return (
    <p className={styles.badge}>
      <Icon name="shield" aria-hidden="true" />
      {t("Inspektor · oznaku dodijelila administracija")}
    </p>
  );
}

/**
 * The inspector's tasks (screen 5, the list): the open ones first, then the findings already
 * sent. A task names the business, its city and the rule; never who reported it.
 */
export async function InspectionTasks({ tasks }: { tasks: InspectionTask[] }) {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const open = tasks.filter((task) => task.status === "assigned");
  const sent = tasks.filter((task) => task.status !== "assigned");
  const row = (task: InspectionTask) => (
    <Row
      key={task.id}
      icon="shop"
      title={<span dir="auto">{task.businessTitle}</span>}
      sub={
        <>
          {task.city && (
            <>
              <bdi>{task.city}</bdi>
              {" · "}
            </>
          )}
          {t(moderationRules[task.rule])}
          {task.finding && ` · ${t(findingKinds[task.finding])}`}
        </>
      }
      value={localDate(task.assignedAt, locale)}
      end={
        task.status === "assigned" ? undefined : (
          <RowPill kind="off">{t(taskStates[task.status])}</RowPill>
        )
      }
      href={inspectionTaskPath(task.id)}
    />
  );
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="inspection-tasks">
      <ScreenBar title={t("Inspekcija")} backHref="/nalog" backLabel={t("Moj profil")} />
      <InspectorBadge />
      <RowGroup title={t("Otvoreni zadaci")}>
        {open.length ? open.map(row) : <Row title={t("Nema otvorenih zadataka.")} />}
      </RowGroup>
      {sent.length > 0 && <RowGroup title={t("Poslani nalazi")}>{sent.map(row)}</RowGroup>}
      <p className={styles.note}>
        {t("Zadatke šalje administracija. Ne najavljuj posjetu, a nalaz pošalji odmah nakon nje.")}
      </p>
    </main>
  );
}
