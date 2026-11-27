import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/guard";
import { connectDB } from "@/lib/db/connect";
import { AdminUser } from "@/lib/models";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardHeader, CardTitle, CardContent, Badge } from "@/components/ui/primitives";
import { PERMISSIONS, SYSTEM_ROLES, roleDef } from "@/lib/auth/permissions";
import { UsersTable } from "./users-table";

export const metadata: Metadata = { title: "User Management" };

export default async function UsersPage() {
  const actor = await requireUser("users.manage");
  await connectDB();
  const users = await AdminUser.find().sort({ role: 1, name: 1 }).lean();
  const actorRank = roleDef(actor.role)?.rank ?? 0;
  const manageable = (role: string) => actor.role === "SUPER_ADMIN" || (roleDef(role)?.rank ?? 0) < actorRank;
  return (
    <div className="animate-fade-up">
      <PageHeader eyebrow="Administration" title="User Management" description="Administrator accounts and their roles. Permissions are enforced on the server for every request." />
      <UsersTable
        users={users.map((u) => ({
          id: u._id.toString(),
          name: u.name,
          email: u.email,
          role: u.role,
          roleName: roleDef(u.role)?.name ?? u.role,
          status: u.status,
          lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
          locked: !!u.lockedUntil && u.lockedUntil > new Date(),
          mustChangePassword: !!u.mustChangePassword,
          manageable: manageable(u.role),
          isSelf: u._id.toString() === actor.id,
        }))}
        roles={SYSTEM_ROLES.map((r) => ({ key: r.key, name: r.name, description: r.description, assignable: manageable(r.key) }))}
      />
      <Card className="mt-8">
        <CardHeader>
          <CardTitle>Roles and permissions</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="py-2 pr-4">Permission</th>
                {SYSTEM_ROLES.map((r) => (
                  <th key={r.key} className="px-3 py-2 text-center">
                    {r.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {Object.entries(PERMISSIONS).map(([p, label]) => (
                <tr key={p}>
                  <td className="py-2 pr-4">
                    {label} <span className="font-mono text-[11px] text-muted-foreground">{p}</span>
                  </td>
                  {SYSTEM_ROLES.map((r) => (
                    <td key={r.key} className="px-3 py-2 text-center">
                      {r.permissions.includes(p as keyof typeof PERMISSIONS) ? <Badge variant="success">✓</Badge> : <span className="text-muted-foreground">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
