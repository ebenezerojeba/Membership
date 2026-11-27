import type { Metadata } from "next";
import { Lock } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { PageHeader } from "@/components/admin/page-header";
import { MemberDirectory } from "./directory";

export const metadata: Metadata = { title: "Membership Directory" };

export default async function MembersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser("members.read");
  const sp = await searchParams;
  const initial = Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const canPhone = user.permissions.includes("members.read_phone");
  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Membership"
        title="Membership Directory"
        description={
          <>
            Search the full register by member ID or name and filter by location, registration date and record quality. Results are paginated on the server.
            {!canPhone && (
              <span className="mt-1 flex items-center gap-1 text-xs">
                <Lock className="size-3" /> Phone numbers are hidden for your role.
              </span>
            )}
          </>
        }
      />
      <MemberDirectory initial={initial} canPhone={canPhone} canExport={user.permissions.includes("members.export")} />
    </div>
  );
}
