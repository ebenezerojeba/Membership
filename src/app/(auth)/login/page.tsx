import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Administrator sign-in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; signedOut?: string; expired?: string }> }) {
  const user = await getCurrentUser();
  if (user) redirect(user.mustChangePassword ? "/change-password" : "/admin");
  const sp = await searchParams;
  return (
    <div className="animate-fade-up">
      <h2 className="font-display text-3xl font-semibold">Sign in</h2>
      <p className="mt-2 text-sm text-muted-foreground">Use the administrator account issued to you by the secretariat.</p>
      <LoginForm next={sp.next} notice={sp.signedOut ? "You have been signed out." : sp.expired ? "Your session expired. Please sign in again." : undefined} />
    </div>
  );
}
