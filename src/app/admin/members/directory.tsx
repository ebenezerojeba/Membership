"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable, type SortingState } from "@tanstack/react-table";
import { Search, X, ChevronLeft, ChevronRight, ChevronsLeft, ArrowUpDown, ArrowUp, ArrowDown, Download, SlidersHorizontal, AlertTriangle, Loader2, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Input, NativeSelect, Card, Alert, Skeleton } from "@/components/ui/primitives";
import { LGAS, WARDS_BY_LGA, titleCase } from "@/lib/geo/reference";
import { QUALITY_FLAG_LABELS } from "@/lib/import/normalize";
import { cn, formatDate, formatNumber } from "@/lib/utils";
import type { MemberRow, SearchResult } from "@/lib/services/members";

type Params = Record<string, string>;
const DEFAULTS: Params = { field: "any", sort: "", dir: "asc", page: "1", pageSize: "25" };
const FILTER_KEYS = ["q", "field", "lga", "ward", "from", "to", "flag", "severity", "corrected", "sort", "dir", "page", "pageSize"];
const SORTABLE: Record<string, string> = { memberId: "memberId", fullName: "lastName", lga: "lga", ward: "ward", registrationDate: "registrationDate" };

function severityBadge(row: MemberRow) {
  if (row.severity === "warning") return <Badge variant="warning">Review</Badge>;
  if (row.corrected) return <Badge variant="info">Corrected</Badge>;
  return <Badge variant="success">OK</Badge>;
}

export function MemberDirectory({ initial, canPhone, canExport }: { initial: Params; canPhone: boolean; canExport: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [params, setParams] = useState<Params>(() => ({ ...DEFAULTS, ...initial }));
  const [qInput, setQInput] = useState(initial.q ?? "");
  const [data, setData] = useState<SearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showFilters, setShowFilters] = useState(Boolean(initial.lga || initial.from || initial.to || initial.flag || initial.severity || initial.corrected));
  const [, startTransition] = useTransition();
  const abortRef = useRef<AbortController | null>(null);

  // Debounce the free-text search
  useEffect(() => {
    const t = setTimeout(() => {
      setParams((p) => (p.q ?? "") === qInput.trim() ? p : { ...p, q: qInput.trim(), page: "1" });
    }, 350);
    return () => clearTimeout(t);
  }, [qInput]);

  const query = useMemo(() => {
    const sp = new URLSearchParams();
    for (const k of FILTER_KEYS) {
      const v = params[k];
      if (v && v !== DEFAULTS[k]) sp.set(k, v);
    }
    return sp.toString();
  }, [params]);

  useEffect(() => {
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }));
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    fetch(`/api/admin/members?${query}`, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Search failed");
        setData(body);
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const set = (patch: Params) => setParams((p) => ({ ...p, page: "1", ...patch }));
  const clearAll = () => {
    setQInput("");
    setParams({ ...DEFAULTS });
  };
  const activeFilters = ["lga", "ward", "from", "to", "flag", "severity", "corrected"].filter((k) => params[k]);

  const col = createColumnHelper<MemberRow>();
  const columns = useMemo(
    () => [
      col.accessor("memberId", {
        header: "Member ID",
        cell: (c) => (
          <Link href={`/admin/members/${c.getValue()}`} className="font-mono text-[12.5px] font-medium text-primary hover:underline">
            {c.getValue()}
          </Link>
        ),
      }),
      col.accessor("fullName", {
        header: "Full name",
        cell: (c) => (
          <Link href={`/admin/members/${c.row.original.memberId}`} className="font-medium text-foreground hover:text-primary">
            {c.getValue() || "—"}
          </Link>
        ),
      }),
      ...(canPhone ? [col.accessor("phone", { header: "Phone", cell: (c) => <span className="font-mono text-[12.5px]">{c.getValue() ?? <span className="text-muted-foreground">—</span>}</span> })] : []),
      col.accessor("lga", { header: "LGA", cell: (c) => titleCase(c.getValue() ?? "—") }),
      col.accessor("ward", { header: "Ward", cell: (c) => <span className="line-clamp-1 max-w-[220px]" title={c.getValue() ?? ""}>{titleCase(c.getValue() ?? "—")}</span> }),
      col.accessor("registrationDate", { header: "Registered", cell: (c) => <span className="tabular whitespace-nowrap">{formatDate(c.getValue())}</span> }),
      col.display({ id: "status", header: "Status", cell: (c) => severityBadge(c.row.original) }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canPhone],
  );

  const effectiveSort = params.sort || data?.sort || "";
  const sorting: SortingState = useMemo(() => {
    const id = Object.entries(SORTABLE).find(([, v]) => v === effectiveSort)?.[0];
    return id ? [{ id, desc: params.dir === "desc" }] : [];
  }, [effectiveSort, params.dir]);

  const table = useReactTable({
    data: data?.rows ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    state: { sorting },
  });

  const page = Number(params.page);
  const pageSize = Number(params.pageSize);
  const total = data?.total ?? 0;
  const pages = data?.maxPage ?? Math.max(1, Math.ceil(total / pageSize));
  const capped = total > pages * pageSize;
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  const wards = params.lga ? WARDS_BY_LGA[params.lga] ?? [] : [];

  const toggleSort = (colId: string) => {
    const field = SORTABLE[colId];
    if (!field) return;
    set({ sort: field, dir: effectiveSort === field && params.dir === "asc" ? "desc" : "asc" });
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder={params.field === "memberId" ? "Member ID, e.g. APC2401…" : "Search by name or member ID…"}
              className="h-11 pl-9 pr-9 text-[15px]"
              aria-label="Search members"
              autoFocus
            />
            {qInput && (
              <button onClick={() => setQInput("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Clear search">
                <X className="size-4" />
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <NativeSelect value={params.field} onChange={(e) => set({ field: e.target.value })} className="h-11 w-auto min-w-40" aria-label="Search field">
              <option value="any">Any name or ID</option>
              <option value="memberId">Membership ID</option>
              <option value="firstName">First name</option>
              <option value="middleName">Middle name</option>
              <option value="lastName">Last name</option>
              <option value="fullName">Full name</option>
            </NativeSelect>
            <Button variant={showFilters || activeFilters.length ? "default" : "secondary"} className="h-11" onClick={() => setShowFilters((s) => !s)}>
              <SlidersHorizontal /> Filters{activeFilters.length ? ` (${activeFilters.length})` : ""}
            </Button>
            {canExport && (
              <Button asChild variant="secondary" className="h-11">
                <a href={`/api/admin/members/export?${query}`} title="Export the current results as CSV">
                  <Download /> <span className="hidden sm:inline">Export</span>
                </a>
              </Button>
            )}
          </div>
        </div>
        {showFilters && (
          <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            <NativeSelect value={params.lga ?? ""} onChange={(e) => set({ lga: e.target.value, ward: "" })} aria-label="LGA">
              <option value="">All LGAs</option>
              {LGAS.map((l) => (
                <option key={l.code} value={l.name}>
                  {l.displayName}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect value={params.ward ?? ""} onChange={(e) => set({ ward: e.target.value })} disabled={!params.lga} aria-label="Ward">
              <option value="">{params.lga ? "All wards" : "Select an LGA first"}</option>
              {wards.map((w) => (
                <option key={w.code} value={w.name}>
                  {w.code} · {titleCase(w.name)}
                </option>
              ))}
            </NativeSelect>
            <Input type="date" value={params.from ?? ""} onChange={(e) => set({ from: e.target.value })} aria-label="Registered from" title="Registered from" />
            <Input type="date" value={params.to ?? ""} onChange={(e) => set({ to: e.target.value })} aria-label="Registered to" title="Registered to" />
            <NativeSelect value={params.severity ?? ""} onChange={(e) => set({ severity: e.target.value })} aria-label="Record status">
              <option value="">Any status</option>
              <option value="warning">Needs review</option>
              <option value="info">Auto-normalised</option>
              <option value="ok">No issues</option>
            </NativeSelect>
            <NativeSelect value={params.flag ?? ""} onChange={(e) => set({ flag: e.target.value })} aria-label="Quality flag">
              <option value="">Any quality flag</option>
              {Object.entries(QUALITY_FLAG_LABELS)
                .filter(([k]) => !["missing_member_id", "invalid_member_id", "duplicate_member_id_in_file"].includes(k))
                .map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
            </NativeSelect>
            <NativeSelect value={params.corrected ?? ""} onChange={(e) => set({ corrected: e.target.value })} aria-label="Corrections">
              <option value="">Corrected or not</option>
              <option value="1">Corrected by admins</option>
              <option value="0">Original import only</option>
            </NativeSelect>
          </div>
        )}
        {(activeFilters.length > 0 || params.q) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            {activeFilters.map((k) => (
              <button key={k} onClick={() => set({ [k]: "", ...(k === "lga" ? { ward: "" } : {}) })} className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 font-medium text-primary-strong hover:bg-primary-soft/70">
                {k === "lga" ? titleCase(params.lga) : k === "ward" ? titleCase(params.ward) : k === "flag" ? QUALITY_FLAG_LABELS[params.flag as keyof typeof QUALITY_FLAG_LABELS] : k === "corrected" ? (params.corrected === "1" ? "Corrected" : "Not corrected") : `${k}: ${params[k]}`}
                <X className="size-3" />
              </button>
            ))}
            <button onClick={clearAll} className="font-semibold text-muted-foreground hover:text-foreground">
              Clear all
            </button>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm">
        <p className="text-muted-foreground">
          {loading && !data ? (
            "Searching…"
          ) : (
            <>
              Showing <strong className="text-foreground tabular">{formatNumber(from)}–{formatNumber(to)}</strong> of{" "}
              <strong className="text-foreground tabular">
                {formatNumber(total)}
                {data?.totalIsLowerBound ? "+" : ""}
              </strong>{" "}
              matching records
              {data && <span className="ml-2 text-xs">({data.tookMs} ms)</span>}
            </>
          )}
        </p>
        <span className="flex items-center gap-3 text-xs text-muted-foreground">
          {effectiveSort === "relevance" && <span>Sorted by best name match · click a column to sort</span>}
          {loading && data && <Loader2 className="size-4 animate-spin" />}
        </span>
      </div>

      {error && (
        <Alert variant="danger">
          <AlertTriangle />
          <span>{error}</span>
        </Alert>
      )}

      {/* Desktop table */}
      <Card className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b border-border bg-muted/60 text-left">
                  {hg.headers.map((h) => {
                    const sortable = Boolean(SORTABLE[h.column.id]);
                    const s = h.column.getIsSorted();
                    return (
                      <th key={h.id} className="whitespace-nowrap px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        {sortable ? (
                          <button onClick={() => toggleSort(h.column.id)} className="inline-flex items-center gap-1 hover:text-foreground">
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            {s === "asc" ? <ArrowUp className="size-3" /> : s === "desc" ? <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                          </button>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody className={cn("divide-y divide-border transition-opacity", loading && data && "opacity-60")}>
              {loading && !data
                ? Array.from({ length: 10 }).map((_, i) => (
                    <tr key={i}>
                      {columns.map((_, j) => (
                        <td key={j} className="px-4 py-3.5">
                          <Skeleton className="h-4 w-full max-w-[160px]" />
                        </td>
                      ))}
                    </tr>
                  ))
                : table.getRowModel().rows.map((r) => (
                    <tr key={r.id} className="hover:bg-primary-soft/40">
                      {r.getVisibleCells().map((c) => (
                        <td key={c.id} className="px-4 py-3">
                          {flexRender(c.column.columnDef.cell, c.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
              {!loading && data && data.rows.length === 0 && (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-16 text-center text-muted-foreground">
                    No members match these criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Mobile cards */}
      <div className="space-y-3 md:hidden">
        {loading && !data
          ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)
          : data?.rows.map((m) => (
              <Link key={m.id} href={`/admin/members/${m.memberId}`} className="block rounded-xl border border-border bg-card p-4 shadow-card active:bg-muted">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{m.fullName}</p>
                    <p className="font-mono text-xs text-primary">{m.memberId}</p>
                  </div>
                  {severityBadge(m)}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                  <dt className="text-muted-foreground">LGA</dt>
                  <dd className="text-right">{titleCase(m.lga ?? "—")}</dd>
                  <dt className="text-muted-foreground">Ward</dt>
                  <dd className="truncate text-right">{titleCase(m.ward ?? "—")}</dd>
                  <dt className="text-muted-foreground">Registered</dt>
                  <dd className="text-right">{formatDate(m.registrationDate)}</dd>
                  {canPhone && (
                    <>
                      <dt className="text-muted-foreground">Phone</dt>
                      <dd className="text-right font-mono">{m.phone ?? "—"}</dd>
                    </>
                  )}
                </dl>
                {m.corrected && (
                  <p className="mt-2 flex items-center gap-1 text-[11px] text-info">
                    <PencilLine className="size-3" /> Corrected by an administrator
                  </p>
                )}
              </Link>
            ))}
        {!loading && data?.rows.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No members match these criteria.</p>}
      </div>

      {capped && (
        <p className="px-1 text-xs text-muted-foreground">
          Browsing is limited to the first {formatNumber(pages * pageSize)} results. Narrow the search with filters (LGA, ward, dates) to reach the others.
        </p>
      )}

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          Rows
          <NativeSelect value={params.pageSize} onChange={(e) => set({ pageSize: e.target.value })} className="h-9 w-20" aria-label="Rows per page">
            {[25, 50, 100].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="secondary" size="icon" disabled={page <= 1} onClick={() => setParams((p) => ({ ...p, page: "1" }))} aria-label="First page">
            <ChevronsLeft />
          </Button>
          <Button variant="secondary" size="icon" disabled={page <= 1} onClick={() => setParams((p) => ({ ...p, page: String(page - 1) }))} aria-label="Previous page">
            <ChevronLeft />
          </Button>
          <span className="px-3 text-sm tabular">
            Page <strong>{formatNumber(page)}</strong> of {formatNumber(pages)}
          </span>
          <Button variant="secondary" size="icon" disabled={page >= pages} onClick={() => setParams((p) => ({ ...p, page: String(page + 1) }))} aria-label="Next page">
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}
