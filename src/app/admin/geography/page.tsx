import type { Metadata } from "next";
import Link from "next/link";
import { Network } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { getStats } from "@/lib/services/stats";
import { connectDB } from "@/lib/db/connect";
import { GeographicReference } from "@/lib/models";
import { PageHeader, StatCard } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { LGAS, WARDS_BY_LGA } from "@/lib/geo/reference";
import { formatNumber } from "@/lib/utils";
import { GeographyExplorer, type LgaRow } from "./explorer";

export const metadata: Metadata = { title: "Geographic Explorer" };

export default async function GeographyPage() {
  const user = await requireUser("analytics.read");
  await connectDB();
  const [snap, lcdaCounts] = await Promise.all([
    getStats(),
    GeographicReference.aggregate<{ _id: string; n: number; verified: number }>([
      { $match: { type: "lcda" } },
      { $group: { _id: "$parentLga", n: { $sum: 1 }, verified: { $sum: { $cond: [{ $eq: ["$verificationStatus", "verified"] }, 1, 0] } } } },
    ]),
  ]);
  const byName = new Map(snap.data.byLga.map((l) => [l.lga, l]));
  const lcda = new Map(lcdaCounts.map((c) => [c._id, c]));
  const rows: LgaRow[] = LGAS.map((l) => {
    const s = byName.get(l.name);
    return {
      lga: l.name,
      displayName: l.displayName,
      slug: l.slug,
      code: l.code,
      count: s?.count ?? 0,
      complete: s?.complete ?? 0,
      withWarnings: s?.withWarnings ?? 0,
      wards: s?.wards ?? 0,
      referenceWards: WARDS_BY_LGA[l.name]?.length ?? 0,
      lcdas: lcda.get(l.name)?.n ?? 0,
      firstReg: s?.firstReg ?? null,
      lastReg: s?.lastReg ?? null,
    };
  }).sort((a, b) => b.count - a.count);
  const totalLcdas = lcdaCounts.reduce((a, c) => a + c.n, 0);
  const verifiedLcdas = lcdaCounts.reduce((a, c) => a + c.verified, 0);
  const unknownLga = snap.data.byLga.filter((l) => !l.code).reduce((a, l) => a + l.count, 0);

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Geography"
        title="Geographic Explorer"
        description="Membership across Lagos State's 20 LGAs and 245 wards. LCDAs are shown from the verified reference list; the register itself records LGA and ward only."
        actions={
          user.permissions.includes("geo.manage") && (
            <Button asChild variant="secondary">
              <Link href="/admin/geography/reference">
                <Network /> LCDA reference data
              </Link>
            </Button>
          )
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="LGAs with members" value={`${snap.data.geography.lgasWithMembers} / ${snap.data.geography.referenceLgas}`} />
        <StatCard label="Wards with members" value={`${snap.data.geography.wardsWithMembers} / ${snap.data.geography.referenceWards}`} />
        <StatCard label="LCDAs in reference" value={`${verifiedLcdas} verified`} sub={`${totalLcdas} listed · ${totalLcdas - verifiedLcdas} pending verification`} />
        <StatCard label="Records with unrecognised LGA" value={formatNumber(unknownLga)} tone={unknownLga ? "warning" : "success"} />
      </div>
      <GeographyExplorer rows={rows} total={snap.data.totals.members} />
    </div>
  );
}
