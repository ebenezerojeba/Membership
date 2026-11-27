import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireUser, HttpError } from "@/lib/auth/guard";
import { getJobView } from "@/lib/services/imports";
import { PageHeader } from "@/components/admin/page-header";
import { JobPanel } from "./job-panel";

export const metadata: Metadata = { title: "Import" };

export default async function ImportJobPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("imports.read");
  const { id } = await params;
  let job;
  try {
    job = await getJobView(id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  }
  return (
    <div className="animate-fade-up">
      <Link href="/admin/imports" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Import History
      </Link>
      <PageHeader eyebrow="Data import" title={job.fileName} description={`Import job ${job.id}`} />
      <JobPanel initial={job} canCommit={user.permissions.includes("imports.commit")} canMembers={user.permissions.includes("members.read")} />
    </div>
  );
}
