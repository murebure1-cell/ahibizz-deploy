"use client";

import { AdminHead } from "./AdminScreen";

/** Dnevnik odluka. */
export function AdminLog({ accountId }: { accountId: string }) {
  return <AdminHead title="Dnevnik odluka" lead={accountId} />;
}
