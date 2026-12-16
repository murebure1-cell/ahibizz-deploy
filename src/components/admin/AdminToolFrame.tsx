"use client";

import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { adminSectionPath, adminToolMenuItem } from "../../lib/admin-navigation";
import { AdminShell } from "./AdminShell";

/**
 * A tool page of the administration in the administration's sidebar, as its home stands, on a
 * computer. The page itself keeps its own checks; this only draws the frame around it.
 */
export function AdminToolFrame({
  accountId,
  name,
  children,
}: {
  accountId: string;
  name: string;
  children: ReactNode;
}) {
  const path = usePathname() ?? "";
  const current = adminToolMenuItem(path);
  const router = useRouter();
  if (!current) return children;
  return (
    <AdminShell
      accountId={accountId}
      name={name}
      current={current}
      decisions={null}
      alerts={null}
      onNavigate={(section) => router.push(adminSectionPath(section))}
      tools
      contentPath={path.startsWith("/sadrzaj") ? path : undefined}
    >
      {children}
    </AdminShell>
  );
}
