"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { formatCompact, formatNumber } from "@/lib/utils";

const C = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)"];
const axis = { fontSize: 11, fill: "var(--muted-foreground)" };

function TipBox({ label, rows }: { label?: string; rows: { name: string; value: number; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-raised">
      {label && <div className="mb-1 font-semibold text-foreground">{label}</div>}
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-2 text-muted-foreground">
          {r.color && <span className="size-2 rounded-full" style={{ background: r.color }} />}
          <span>{r.name}</span>
          <span className="ml-auto pl-3 font-mono font-semibold text-foreground tabular">{formatNumber(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

type TipProps = { active?: boolean; label?: string | number; payload?: readonly { name?: string | number; value?: unknown; color?: string; payload?: unknown }[] };
function makeTip(labelFmt?: (l: string) => string) {
  return function Tip({ active, payload, label }: TipProps) {
    if (!active || !payload?.length) return null;
    return <TipBox label={labelFmt ? labelFmt(String(label)) : String(label ?? "")} rows={payload.map((p) => ({ name: String(p.name ?? ""), value: Number(p.value ?? 0), color: p.color }))} />;
  };
}

export function TrendArea({ data, xKey, yKey, name = "Registrations", height = 260, labelFormat }: { data: Record<string, string | number>[]; xKey: string; yKey: string; name?: string; height?: number; labelFormat?: "month" | "day" }) {
  const fmt = (v: string) => {
    if (labelFormat === "month") {
      const [y, m] = v.split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-NG", { month: "short", year: "2-digit", timeZone: "UTC" });
    }
    if (labelFormat === "day") return new Date(v + "T00:00:00Z").toLocaleDateString("en-NG", { day: "numeric", month: "short", timeZone: "UTC" });
    return v;
  };
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey={xKey} tick={axis} tickLine={false} axisLine={false} tickFormatter={fmt} minTickGap={24} />
        <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => formatCompact(v)} width={48} />
        <Tooltip content={makeTip(fmt)} cursor={{ stroke: "var(--border)" }} />
        <Area type="monotone" dataKey={yKey} name={name} stroke="var(--chart-1)" strokeWidth={2} fill="url(#trendFill)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function CumulativeLine({ data, height = 260 }: { data: { month: string; count: number }[]; height?: number }) {
  const rows = data.reduce<{ month: string; total: number }[]>((acc, d) => [...acc, { month: d.month, total: (acc[acc.length - 1]?.total ?? 0) + d.count }], []);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={rows} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="month" tick={axis} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => formatCompact(v)} width={48} />
        <Tooltip content={makeTip()} />
        <Line type="stepAfter" dataKey="total" name="Cumulative members" stroke="var(--chart-1)" strokeWidth={2.5} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function HBar({ data, height, valueName = "Members", color = "var(--chart-1)" }: { data: { label: string; value: number }[]; height?: number; valueName?: string; color?: string }) {
  const h = height ?? Math.max(160, data.length * 30 + 20);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke="var(--border)" />
        <XAxis type="number" tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => formatCompact(v)} />
        <YAxis type="category" dataKey="label" tick={{ ...axis, fill: "var(--foreground)" }} tickLine={false} axisLine={false} width={130} />
        <Tooltip content={makeTip()} cursor={{ fill: "var(--muted)" }} />
        <Bar dataKey="value" name={valueName} fill={color} radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function GroupedBar({ data, keys, height = 300 }: { data: Record<string, string | number>[]; keys: { key: string; name: string }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} interval={0} angle={-35} textAnchor="end" height={70} />
        <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => formatCompact(v)} width={48} />
        <Tooltip content={makeTip()} cursor={{ fill: "var(--muted)" }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {keys.map((k, i) => (
          <Bar key={k.key} dataKey={k.key} name={k.name} fill={C[i % C.length]} radius={[3, 3, 0, 0]} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Donut({ data, height = 220, centerLabel, centerValue }: { data: { name: string; value: number }[]; height?: number; centerLabel?: string; centerValue?: string }) {
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip content={({ active, payload }) => (active && payload?.length ? <TipBox rows={[{ name: String(payload[0].name), value: Number(payload[0].value), color: String(payload[0].payload?.fill ?? "") }]} /> : null)} />
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={1.5} stroke="none">
            {data.map((_, i) => (
              <Cell key={i} fill={C[i % C.length]} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      {centerValue && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-semibold tabular">{centerValue}</span>
          {centerLabel && <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{centerLabel}</span>}
        </div>
      )}
    </div>
  );
}

export const CHART_COLORS = C;
