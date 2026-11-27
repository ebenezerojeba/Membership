import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Info } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { connectDB } from "@/lib/db/connect";
import { GeographicReference } from "@/lib/models";
import { PageHeader } from "@/components/admin/page-header";
import { Alert } from "@/components/ui/primitives";
import { LcdaTable } from "./lcda-table";

export const metadata: Metadata = { title: "LCDA reference data" };

export default async function ReferencePage() {
  await requireUser("geo.manage");
  await connectDB();
  const rows = await GeographicReference.find({ type: "lcda" }).sort({ parentLga: 1, name: 1 }).lean();
  return (
    <div className="animate-fade-up">
      <Link href="/admin/geography" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Geographic Explorer
      </Link>
      <PageHeader title="LCDA reference data" description="Lagos State's Local Council Development Areas and their parent LGAs. Only verified entries appear on the public website." />
      <Alert variant="info" className="mb-5">
        <Info />
        <div>
          The 37 LCDAs were seeded from the commonly published list (20 LGAs + 37 LCDAs = 57 councils). Confirm each name and parent LGA against an official Lagos State source before verifying. The membership register has no LCDA field, so members are never assigned to an LCDA automatically.
        </div>
      </Alert>
      <LcdaTable
        items={rows.map((r) => ({ id: r._id.toString(), name: r.name, parentLga: r.parentLga ?? "", status: r.verificationStatus, source: r.source ?? "", verifiedAt: r.verifiedAt?.toISOString() ?? null }))}
      />
    </div>
  );
}
