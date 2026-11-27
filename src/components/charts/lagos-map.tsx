"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { geoIdentity, geoPath } from "d3-geo";
import type { FeatureCollection, Geometry } from "geojson";
import boundaries from "@/data/lagos-lga-boundaries.json";
import { formatNumber } from "@/lib/utils";

type Props = {
  values: Record<string, number | null>; // keyed by canonical LGA name
  labels: Record<string, string>; // canonical → display name
  hrefs?: Record<string, string>;
  selected?: string | null;
  height?: number;
  metricLabel?: string;
};

const fc = boundaries as unknown as FeatureCollection<Geometry, { lga: string }> & { metadata: { attribution: string } };
const W = 720;
const H = 380;

// Sequential green ramp (light → APC green)
const RAMP = ["#e6f2eb", "#c4e3d0", "#93cdaa", "#5bb180", "#27925a", "#0b6b3f", "#064a2b"];

export function LagosMap({ values, labels, hrefs, selected, height, metricLabel = "Members" }: Props) {
  const router = useRouter();
  const [hover, setHover] = useState<{ lga: string; x: number; y: number } | null>(null);

  const { paths, scale } = useMemo(() => {
    // Planar projection: robust to polygon winding and accurate enough at this scale.
    const projection = geoIdentity().reflectY(true).fitExtent([[8, 8], [W - 8, H - 8]], fc);
    const path = geoPath(projection);
    const nums = Object.values(values).filter((v): v is number => typeof v === "number");
    const max = Math.max(1, ...nums);
    const min = nums.length ? Math.min(...nums) : 0;
    const scale = (v: number | null | undefined) => {
      if (v === null || v === undefined) return "#eceae4";
      const t = max === min ? 1 : (v - min) / (max - min);
      return RAMP[Math.min(RAMP.length - 1, Math.floor(t * (RAMP.length - 1) + 0.0001))];
    };
    return {
      paths: fc.features.map((f) => ({ lga: f.properties.lga, d: path(f) ?? "", centroid: path.centroid(f) })),
      scale,
    };
  }, [values]);

  const hv = hover ? values[hover.lga] : null;
  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" style={height ? { height } : undefined} role="img" aria-label="Map of Lagos State local government areas">
        <rect x={0} y={0} width={W} height={H} fill="transparent" />
        {paths.map((p) => {
          const isSel = selected === p.lga;
          return (
            <path
              key={p.lga}
              d={p.d}
              fill={scale(values[p.lga])}
              stroke={isSel ? "#15191c" : "#ffffff"}
              strokeWidth={isSel ? 2 : 0.9}
              className="cursor-pointer transition-[filter,opacity] duration-150 hover:brightness-95"
              style={{ opacity: hover && hover.lga !== p.lga ? 0.82 : 1 }}
              onMouseMove={(e) => {
                const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                setHover({ lga: p.lga, x: e.clientX - r.left, y: e.clientY - r.top });
              }}
              onMouseLeave={() => setHover(null)}
              onClick={() => hrefs?.[p.lga] && router.push(hrefs[p.lga])}
              tabIndex={hrefs ? 0 : -1}
              onKeyDown={(e) => e.key === "Enter" && hrefs?.[p.lga] && router.push(hrefs[p.lga])}
              aria-label={`${labels[p.lga] ?? p.lga}: ${values[p.lga] ?? "n/a"} ${metricLabel}`}
            />
          );
        })}
      </svg>
      {hover && (
        <div className="pointer-events-none absolute z-10 rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-raised" style={{ left: Math.min(hover.x + 12, W), top: hover.y + 12 }}>
          <div className="font-semibold text-foreground">{labels[hover.lga] ?? hover.lga}</div>
          <div className="text-muted-foreground">
            {metricLabel}: <span className="font-mono font-semibold text-foreground">{hv === null || hv === undefined ? "—" : formatNumber(hv)}</span>
          </div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <span>Fewer</span>
          {RAMP.map((c) => (
            <span key={c} className="h-2 w-5 rounded-sm" style={{ background: c }} />
          ))}
          <span>More {metricLabel.toLowerCase()}</span>
        </div>
        <span>{fc.metadata.attribution}</span>
      </div>
    </div>
  );
}
