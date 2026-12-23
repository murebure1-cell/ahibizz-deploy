"use client";

import { AdminHead } from "./AdminScreen";

/** "Krediti i uplate": what members paid and what billing holds for a person to look at. */
export function AdminPayments({
  accountId,
  billing,
}: {
  accountId: string;
  billing: "test" | "live" | null;
}) {
  return <AdminHead lead={`${accountId} ${billing}`} />;
}
