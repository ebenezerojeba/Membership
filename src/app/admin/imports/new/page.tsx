import type { Metadata } from "next";
import { Terminal } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { env } from "@/lib/env";
import { PageHeader } from "@/components/admin/page-header";
import { Card } from "@/components/ui/primitives";
import { MEMBER_FIELDS } from "@/lib/import/normalize";
import { Uploader } from "./uploader";

export const metadata: Metadata = { title: "Data Import" };

export default async function NewImportPage() {
  await requireUser("imports.create");
  return (
    <div className="animate-fade-up">
      <PageHeader eyebrow="Data" title="Data Import" description="Add or update membership records from a CSV or Excel file. Files are validated in full before anything is written." />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div>
          <Uploader maxMb={env().IMPORT_UPLOAD_MAX_MB} maxXlsxMb={Math.min(env().IMPORT_XLSX_MAX_MB, env().IMPORT_UPLOAD_MAX_MB)} />
        </div>
        <div className="space-y-4">
          <Card className="p-5">
            <h3 className="text-sm font-semibold">Expected columns</h3>
            <ul className="mt-3 space-y-1.5">
              {MEMBER_FIELDS.map((f) => (
                <li key={f} className="flex items-center justify-between font-mono text-xs">
                  {f}
                  {f === "member_id" && <span className="rounded bg-signal-soft px-1.5 py-0.5 font-sans text-[10px] font-bold uppercase text-signal">required</span>}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">Different header names can be mapped in the next step. Member IDs and phone numbers are always read as text, so leading zeros are preserved.</p>
          </Card>
          <Card className="p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Terminal className="size-4" /> Very large files
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              The initial register (≈900,000 rows) and other very large files should be loaded from a secure server with the import script. It uses the same validation, confirmation and checkpointing:
            </p>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-charcoal p-3 text-[11px] text-white/90">npm run data:import -- --file &quot;register.xlsx&quot;</pre>
          </Card>
        </div>
      </div>
    </div>
  );
}
