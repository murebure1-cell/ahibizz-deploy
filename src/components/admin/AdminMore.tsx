"use client";

import { AdminHead } from "./AdminScreen";

/** Više. */
export function AdminMore({ accountId }: { accountId: string }) {
  return <AdminHead title="Više" lead={accountId} />;
}
