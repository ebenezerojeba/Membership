"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, FileSpreadsheet, X, Loader2, AlertTriangle, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Progress, Alert } from "@/components/ui/primitives";
import { cn, formatBytes } from "@/lib/utils";

const STEPS = ["Select file", "Upload", "Map columns", "Validate", "Review & confirm", "Import", "Report"];

export function Stepper({ current }: { current: number }) {
  return (
    <ol className="mb-8 flex flex-wrap gap-x-1 gap-y-2">
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-1">
          <span
            className={cn(
              "flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold",
              i < current ? "bg-primary-soft text-primary-strong" : i === current ? "bg-primary text-white" : "bg-muted text-muted-foreground",
            )}
          >
            <span className="font-mono">{i + 1}</span> {s}
          </span>
          {i < STEPS.length - 1 && <span className="h-px w-3 bg-border" />}
        </li>
      ))}
    </ol>
  );
}

export function Uploader({ maxMb, maxXlsxMb }: { maxMb: number; maxXlsxMb: number }) {
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dupWarning, setDupWarning] = useState<{ id: string; message: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const pick = (f: File | undefined | null) => {
    setError(null);
    setDupWarning(null);
    if (!f) return;
    const ext = f.name.toLowerCase().split(".").pop();
    if (ext !== "csv" && ext !== "xlsx") return setError("Choose a .csv or .xlsx file.");
    const limit = ext === "xlsx" ? maxXlsxMb : maxMb;
    if (f.size > limit * 1048576) return setError(`This file is ${formatBytes(f.size)}. ${ext === "xlsx" ? "Excel files" : "Files"} above ${limit} MB must be imported with the server-side script (npm run data:import).`);
    if (f.size === 0) return setError("The file is empty.");
    setFile(f);
  };

  async function call(url: string, init?: RequestInit) {
    const r = await fetch(url, init);
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(body.error ?? `Request failed (${r.status})`), { code: body.code, status: r.status });
    return body;
  }

  async function complete(id: string, allowReimport: boolean) {
    await call(`/api/admin/imports/${id}/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ allowReimport }) });
    router.push(`/admin/imports/${id}`);
  }

  async function upload() {
    if (!file) return;
    setError(null);
    setProgress(0);
    try {
      const job = await call("/api/admin/imports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileName: file.name, size: file.size }) });
      for (let i = 0; i < job.totalChunks; i++) {
        const blob = file.slice(i * job.chunkSize, Math.min(file.size, (i + 1) * job.chunkSize));
        let attempt = 0;
        // retry each chunk a few times; chunks are idempotent
        while (true) {
          try {
            await call(`/api/admin/imports/${job.id}/chunks/${i}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: blob });
            break;
          } catch (e) {
            if (++attempt >= 4) throw e;
            await new Promise((r) => setTimeout(r, attempt * 1000));
          }
        }
        setProgress(((i + 1) / job.totalChunks) * 100);
      }
      try {
        await complete(job.id, false);
      } catch (e) {
        const err = e as Error & { code?: string };
        if (err.code === "duplicate_file") {
          setDupWarning({ id: job.id, message: err.message });
          setProgress(null);
          return;
        }
        throw e;
      }
    } catch (e) {
      setError((e as Error).message);
      setProgress(null);
    }
  }

  const uploading = progress !== null;
  return (
    <>
      <Stepper current={file ? 1 : 0} />
      <Card className="p-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          onClick={() => !uploading && inputRef.current?.click()}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors",
            drag ? "border-primary bg-primary-soft" : "border-border bg-paper hover:border-primary/50 hover:bg-primary-soft/30",
          )}
        >
          <input ref={inputRef} type="file" accept=".csv,.xlsx" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          <span className="rounded-full bg-primary-soft p-4 text-primary">
            <UploadCloud className="size-7" />
          </span>
          <p className="mt-4 font-semibold">Drop a CSV or Excel (.xlsx) file here, or click to browse</p>
          <p className="mt-1 text-sm text-muted-foreground">CSV up to {maxMb} MB, Excel up to {maxXlsxMb} MB. The first row must contain column headers.</p>
        </div>

        {file && (
          <div className="mt-5 flex items-center gap-4 rounded-xl border border-border p-4">
            <FileSpreadsheet className="size-8 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
              {uploading && <Progress value={progress} className="mt-2" />}
            </div>
            {!uploading && (
              <Button variant="ghost" size="icon" onClick={() => setFile(null)} aria-label="Remove file">
                <X />
              </Button>
            )}
          </div>
        )}

        {error && (
          <Alert variant="danger" className="mt-5">
            <AlertTriangle />
            <span>{error}</span>
          </Alert>
        )}
        {dupWarning && (
          <Alert variant="warning" className="mt-5">
            <AlertTriangle />
            <div className="space-y-3">
              <p>{dupWarning.message}</p>
              <Button size="sm" variant="secondary" onClick={() => complete(dupWarning.id, true).catch((e) => setError((e as Error).message))}>
                Import again anyway
              </Button>
            </div>
          </Alert>
        )}

        <div className="mt-6 flex items-center justify-between gap-4">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Info className="size-3.5" /> Nothing is written to the membership register until you review the validation summary and confirm.
          </p>
          <Button onClick={upload} disabled={!file || uploading} size="lg">
            {uploading ? <Loader2 className="animate-spin" /> : <UploadCloud />}
            {uploading ? `Uploading ${Math.round(progress ?? 0)}%` : "Upload & continue"}
          </Button>
        </div>
      </Card>
    </>
  );
}
