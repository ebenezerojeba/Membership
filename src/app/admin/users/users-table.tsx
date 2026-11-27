"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus, MoreHorizontal, KeyRound, ShieldOff, ShieldCheck, Unlock, LogOut, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, Input, NativeSelect, Alert } from "@/components/ui/primitives";
import { Dialog, DialogContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/overlays";
import { createUserAction, resetPasswordAction, updateUserAction } from "./actions";
import { formatDateTime, initials } from "@/lib/utils";

export type UserItem = { id: string; name: string; email: string; role: string; roleName: string; status: string; lastLoginAt: string | null; locked: boolean; mustChangePassword: boolean; manageable: boolean; isSelf: boolean };

export function UsersTable({ users, roles }: { users: UserItem[]; roles: { key: string; name: string; description: string; assignable: boolean }[] }) {
  const [createOpen, setCreateOpen] = useState(false);
  const [secret, setSecret] = useState<{ email: string; password: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string; password?: string }>, email?: string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        toast.success(r.message ?? "Done");
        if (r.password && email) setSecret({ email, password: r.password });
        router.refresh();
      } else toast.error(r.error);
    });

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setCreateOpen(true)}>
          <UserPlus /> Add administrator
        </Button>
      </div>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/60 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="px-5 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last sign-in</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-muted/40">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-strong">{initials(u.name)}</span>
                      <div>
                        <p className="font-medium">
                          {u.name} {u.isSelf && <span className="text-xs text-muted-foreground">(you)</span>}
                        </p>
                        <p className="text-xs text-muted-foreground">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {u.manageable && !u.isSelf ? (
                      <NativeSelect value={u.role} onChange={(e) => run(() => updateUserAction(u.id, { role: e.target.value }))} className="h-8 w-40 text-xs" aria-label={`Role for ${u.name}`} disabled={pending}>
                        {roles
                          .filter((r) => r.assignable || r.key === u.role)
                          .map((r) => (
                            <option key={r.key} value={r.key}>
                              {r.name}
                            </option>
                          ))}
                      </NativeSelect>
                    ) : (
                      <Badge variant="neutral">{u.roleName}</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={u.status === "active" ? "success" : "danger"}>{u.status}</Badge>
                      {u.locked && <Badge variant="warning">locked</Badge>}
                      {u.mustChangePassword && <Badge variant="info">temp password</Badge>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</td>
                  <td className="px-5 py-3 text-right">
                    {u.manageable && !u.isSelf && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Manage ${u.name}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuLabel>{u.email}</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onSelect={() => window.confirm(`Issue a new temporary password for ${u.email}? Their current sessions will end.`) && run(() => resetPasswordAction(u.id), u.email)}>
                            <KeyRound /> Reset password
                          </DropdownMenuItem>
                          {u.locked && (
                            <DropdownMenuItem onSelect={() => run(() => updateUserAction(u.id, { unlock: true }))}>
                              <Unlock /> Unlock account
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onSelect={() => run(() => updateUserAction(u.id, { revokeSessions: true }))}>
                            <LogOut /> Sign out everywhere
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {u.status === "active" ? (
                            <DropdownMenuItem className="text-signal" onSelect={() => window.confirm(`Suspend ${u.email}? They will be signed out immediately.`) && run(() => updateUserAction(u.id, { status: "suspended" }))}>
                              <ShieldOff /> Suspend
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem onSelect={() => run(() => updateUserAction(u.id, { status: "active" }))}>
                              <ShieldCheck /> Reactivate
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent title="Add administrator" description="A temporary password will be generated. Share it with the person through a secure channel; they must change it at first sign-in.">
          <form
            action={(fd) =>
              start(async () => {
                const email = String(fd.get("email"));
                const r = await createUserAction({ name: fd.get("name"), email, role: fd.get("role") });
                if (r.ok) {
                  setCreateOpen(false);
                  setSecret({ email, password: r.password! });
                  router.refresh();
                } else toast.error(r.error);
              })
            }
            className="space-y-4"
          >
            <Field label="Full name">
              <Input name="name" required autoComplete="off" />
            </Field>
            <Field label="Email">
              <Input name="email" type="email" required autoComplete="off" />
            </Field>
            <Field label="Role">
              <NativeSelect name="role" defaultValue="VIEWER">
                {roles
                  .filter((r) => r.assignable)
                  .map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.name} — {r.description}
                    </option>
                  ))}
              </NativeSelect>
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />} Create account
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!secret} onOpenChange={(o) => !o && setSecret(null)}>
        <DialogContent title="Temporary password" description="This password is shown only once. Copy it now and share it securely.">
          <Alert variant="warning" className="mb-4">
            <KeyRound />
            <span>Do not send passwords by SMS or public chat. The user must replace it at first sign-in.</span>
          </Alert>
          <p className="text-sm text-muted-foreground">{secret?.email}</p>
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-border bg-muted p-3">
            <code className="flex-1 select-all font-mono text-base">{secret?.password}</code>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(secret?.password ?? "");
                toast.success("Copied");
              }}
            >
              <Copy /> Copy
            </Button>
          </div>
          <div className="mt-5 flex justify-end">
            <Button onClick={() => setSecret(null)}>Done</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
