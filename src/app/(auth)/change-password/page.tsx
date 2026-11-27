import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { ChangePasswordForm } from "./form";

export const metadata: Metadata = { title: "Change password", robots: { index: false } };

export default async function ChangePasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <div className="animate-fade-up">
      <h2 className="font-display text-3xl font-semibold">{user.mustChangePassword ? "Set your password" : "Change password"}</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {user.mustChangePassword ? "For security, replace the temporary password you were given before continuing." : "Choose a new password for your account."} Signed in as <strong className="text-foreground">{user.email}</strong>.
      </p>
      <ChangePasswordForm />
    </div>
  );
}
