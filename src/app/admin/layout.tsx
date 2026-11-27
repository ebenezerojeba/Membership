import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/guard";
import { AdminShell } from "@/components/admin/shell";
import { logoutAction } from "@/app/(auth)/actions";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · APC Lagos Admin" }, robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Every page also checks its own permission; this guards the shell itself.
  const user = await requireUser();
  return (
    <AdminShell user={{ name: user.name, email: user.email, roleName: user.roleName, permissions: user.permissions }} logoutAction={logoutAction}>
      {children}
    </AdminShell>
  );
}
