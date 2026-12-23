import type { Pool, PoolClient } from "pg";
import type { InspectionTask, InspectionTasks } from "../../lib/moderation";
import { createAccountAccess } from "../auth/accounts";
import type { AuthService, CurrentAuthUser } from "../auth/service";
import { normalizeRasterImage } from "../media/normalize-image";
import { moderationImage } from "./service";
import { moderationTransaction } from "./transaction";
import { moderationUuid, readFindingRequest, refuse } from "./validation";

/**
 * The inspector's side (spec section 5.2). An inspector is an approved member with a confirmed
 * address whom the administration marked; he reads only his own tasks, never the report behind
 * one, who sent it, a warning or another inspector, and he never gives a warning.
 */
const taskColumns = `i.id, b.title AS "businessTitle", b.address_line AS "addressLine", b.city,
  i.rule, i.brief, i.status, i.assigned_at AS "assignedAt", i.finding, i.observed,
  to_char(i.visited_on, 'YYYY-MM-DD') AS "visitedOn",
  COALESCE((SELECT array_agg(x.slot::int ORDER BY x.slot) FROM inspection_image x
            WHERE x.inspection_id = i.id), '{}') AS images`;
const taskSource = "inspection i JOIN directory_business b ON b.id = i.business_id";
type TaskRow = Omit<InspectionTask, "assignedAt"> & { assignedAt: Date };
const task = (row: TaskRow): InspectionTask => ({
  ...row,
  assignedAt: row.assignedAt.toISOString(),
});
/** How many sent tasks the list keeps beside the open ones. */
export const inspectionHistory = 20;

export function createInspectionService(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  async function inspector<T>(
    headers: Headers,
    lock: "read" | "write",
    body: (client: PoolClient, actor: CurrentAuthUser) => Promise<T>,
  ): Promise<T> {
    const current = await access.session(headers);
    return moderationTransaction(pool, async (client) => {
      const actor = await access.authority(client, current, false, lock);
      const marked = await client.query("SELECT 1 FROM inspector WHERE user_id = $1", [actor.id]);
      if (!marked.rowCount) refuse(403, "INSPECTOR_REQUIRED");
      return body(client, actor);
    });
  }
  /** Locks one of the inspector's own tasks; a cancelled one is not his any more. */
  async function ownTask(client: PoolClient, actor: CurrentAuthUser, id: string) {
    const { rows } = await client.query<{
      status: string;
      finding: string | null;
      observed: string | null;
      visitedOn: string | null;
      assignedDay: string;
      today: string;
    }>(
      `SELECT status, finding, observed, to_char(visited_on, 'YYYY-MM-DD') AS "visitedOn",
         to_char(assigned_at AT TIME ZONE 'Europe/Sarajevo', 'YYYY-MM-DD') AS "assignedDay",
         to_char(now() AT TIME ZONE 'Europe/Sarajevo', 'YYYY-MM-DD') AS today
       FROM inspection WHERE id = $1 AND inspector_user_id = $2 AND status <> 'cancelled'
       FOR UPDATE`,
      [id, actor.id],
    );
    if (!rows[0]) refuse(404, "TASK_NOT_FOUND");
    return rows[0];
  }

  return {
    /** The open tasks and the last sent ones. */
    async tasks(headers: Headers): Promise<InspectionTasks> {
      return inspector(headers, "read", async (client, actor) => {
        const { rows } = await client.query<TaskRow>(
          `(SELECT ${taskColumns} FROM ${taskSource}
             WHERE i.inspector_user_id = $1 AND i.status = 'assigned'
             ORDER BY i.assigned_at, i.id LIMIT 500)
           UNION ALL
           (SELECT ${taskColumns} FROM ${taskSource}
             WHERE i.inspector_user_id = $1 AND i.status IN ('reported','warned','closed')
             ORDER BY i.reported_at DESC, i.id LIMIT $2)`,
          [actor.id, inspectionHistory],
        );
        return { accountId: actor.id, items: rows.map(task) };
      });
    },

    async task(headers: Headers, idInput: unknown): Promise<InspectionTask> {
      const id = moderationUuid(idInput);
      return inspector(headers, "read", async (client, actor) => {
        const { rows } = await client.query<TaskRow>(
          `SELECT ${taskColumns} FROM ${taskSource}
           WHERE i.id = $1 AND i.inspector_user_id = $2 AND i.status <> 'cancelled'`,
          [id, actor.id],
        );
        if (!rows[0]) refuse(404, "TASK_NOT_FOUND");
        return task(rows[0]);
      });
    },

    /**
     * A photo of the visit, while the finding is not sent; a second one replaces the slot. The
     * picture is read and decoded only for the inspector whose open task it is.
     */
    async putImage(
      headers: Headers,
      idInput: unknown,
      slot: number,
      upload: () => Promise<Uint8Array>,
    ) {
      const id = moderationUuid(idInput);
      const assigned = async (client: PoolClient, actor: CurrentAuthUser) => {
        if ((await ownTask(client, actor, id)).status !== "assigned") refuse(409, "TASK_CHANGED");
      };
      await inspector(headers, "read", assigned);
      const image = await normalizeRasterImage(await upload(), moderationImage);
      return inspector(headers, "write", async (client, actor) => {
        await assigned(client, actor);
        await client.query(
          `INSERT INTO inspection_image (inspection_id, slot, bytes, mime, width, height)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (inspection_id, slot) DO UPDATE SET bytes = EXCLUDED.bytes,
             mime = EXCLUDED.mime, width = EXCLUDED.width, height = EXCLUDED.height,
             created_at = now()`,
          [id, slot, image.bytes, image.mime, image.width, image.height],
        );
        return { slot };
      });
    },

    async deleteImage(headers: Headers, idInput: unknown, slot: number) {
      const id = moderationUuid(idInput);
      return inspector(headers, "write", async (client, actor) => {
        if ((await ownTask(client, actor, id)).status !== "assigned") refuse(409, "TASK_CHANGED");
        await client.query("DELETE FROM inspection_image WHERE inspection_id = $1 AND slot = $2", [
          id,
          slot,
        ]);
        return { slot };
      });
    },

    /**
     * Sends the finding: assigned → reported. The visit day is not after today in Sarajevo and
     * not before the day of the task. Sending the same finding again answers as sent.
     */
    async finding(headers: Headers, idInput: unknown, input: unknown) {
      const id = moderationUuid(idInput);
      const request = readFindingRequest(input);
      return inspector(headers, "write", async (client, actor) => {
        const current = await ownTask(client, actor, id);
        if (current.status !== "assigned") {
          if (
            current.finding === request.finding &&
            current.observed === request.observed &&
            current.visitedOn === request.visitedOn
          )
            return { status: "reported" as const };
          refuse(409, "TASK_CHANGED");
        }
        if (request.visitedOn > current.today || request.visitedOn < current.assignedDay)
          refuse(400, "VISIT_DATE_INVALID");
        await client.query(
          `UPDATE inspection SET status = 'reported', finding = $2, observed = $3,
             visited_on = $4::date, reported_at = now() WHERE id = $1`,
          [id, request.finding, request.observed, request.visitedOn],
        );
        return { status: "reported" as const };
      });
    },
  };
}

export type InspectionService = ReturnType<typeof createInspectionService>;
