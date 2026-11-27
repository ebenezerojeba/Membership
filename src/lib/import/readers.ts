/**
 * Streaming row readers for CSV and XLSX sources stored on local disk (CLI)
 * or in MongoDB GridFS (web uploads). Rows are yielded one at a time; the
 * whole file is never held in memory.
 *
 * Row numbers follow spreadsheet conventions: the header is row 1 and the
 * first data row is row 2, so error reports line up with what people see
 * when they open the file.
 */
import fs from "node:fs";
import { Readable } from "node:stream";
import mongoose from "mongoose";
import { ImportUploadChunk } from "@/lib/models/ImportUploadChunk";
import { parse } from "csv-parse";
import ExcelJS from "exceljs";

export type FileType = "csv" | "xlsx";
export type StoredFile = { kind: "local"; localPath: string } | { kind: "chunks"; jobId: mongoose.Types.ObjectId | string };
export type SourceRow = { row: number; record: Record<string, unknown> };

export function openByteStream(file: StoredFile): Readable {
  if (file.kind === "local") return fs.createReadStream(file.localPath, { highWaterMark: 1 << 20 });
  const jobId = typeof file.jobId === "string" ? new mongoose.Types.ObjectId(file.jobId) : file.jobId;
  async function* chunks() {
    // fetch one chunk at a time so memory use stays at a few MB
    for (let index = 0; ; index++) {
      const c = await ImportUploadChunk.findOne({ jobId, index }, { data: 1 }).lean<{ data: { buffer: ArrayBuffer } | Buffer }>();
      if (!c) return;
      const d = c.data as unknown;
      yield Buffer.isBuffer(d) ? d : Buffer.from((d as { buffer: Uint8Array }).buffer);
    }
  }
  return Readable.from(chunks());
}

export function detectFileType(fileName: string): FileType | null {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "csv") return "csv";
  if (ext === "xlsx") return "xlsx";
  return null;
}

/** Make headers unique and non-empty so they can be used as record keys. */
function normalizeHeaders(values: unknown[]): string[] {
  const seen = new Map<string, number>();
  return values.map((v, i) => {
    let h = v === null || v === undefined ? "" : String(typeof v === "object" && v && "richText" in v ? (v as { richText: { text: string }[] }).richText.map((r) => r.text).join("") : v).trim();
    if (!h) h = `column_${i + 1}`;
    const n = seen.get(h) ?? 0;
    seen.set(h, n + 1);
    return n ? `${h}_${n + 1}` : h;
  });
}

export type RowStream = { headers: Promise<string[]>; rows: AsyncGenerator<SourceRow> };

/**
 * Stream rows. `afterRow` skips rows up to and including that row number,
 * which is how interrupted jobs resume (XLSX cannot be seeked, so skipped
 * rows are still parsed but not processed).
 */
export function streamRows(file: StoredFile, type: FileType, afterRow = 0): RowStream {
  let resolveHeaders!: (h: string[]) => void;
  let rejectHeaders!: (e: unknown) => void;
  const headers = new Promise<string[]>((res, rej) => {
    resolveHeaders = res;
    rejectHeaders = rej;
  });
  headers.catch(() => {});

  async function* csvRows(): AsyncGenerator<SourceRow> {
    const parser = openByteStream(file).pipe(
      parse({ bom: true, relax_column_count: true, relax_quotes: true, skip_empty_lines: true, trim: false }),
    );
    let hdr: string[] | null = null;
    let rowNo = 1;
    for await (const rec of parser as AsyncIterable<string[]>) {
      if (!hdr) {
        hdr = normalizeHeaders(rec);
        resolveHeaders(hdr);
        continue;
      }
      rowNo++;
      if (rowNo <= afterRow) continue;
      const record: Record<string, unknown> = {};
      hdr.forEach((h, i) => (record[h] = rec[i] === undefined || rec[i] === "" ? null : rec[i]));
      yield { row: rowNo, record };
    }
    if (!hdr) resolveHeaders([]);
  }

  async function* xlsxRows(): AsyncGenerator<SourceRow> {
    const reader = new ExcelJS.stream.xlsx.WorkbookReader(openByteStream(file), {
      sharedStrings: "cache",
      worksheets: "emit",
      styles: "cache",
      hyperlinks: "ignore",
      entries: "emit",
    });
    let hdr: string[] | null = null;
    for await (const ws of reader) {
      for await (const r of ws) {
        const values = (r.values as unknown[]).slice(1);
        if (!hdr) {
          hdr = normalizeHeaders(values);
          resolveHeaders(hdr);
          continue;
        }
        if (r.number <= afterRow) continue;
        if (values.every((v) => v === null || v === undefined || v === "")) continue;
        const record: Record<string, unknown> = {};
        hdr.forEach((h, i) => (record[h] = values[i] ?? null));
        yield { row: r.number, record };
      }
      break; // first worksheet only
    }
    if (!hdr) resolveHeaders([]);
  }

  const inner = type === "csv" ? csvRows() : xlsxRows();
  async function* guarded(): AsyncGenerator<SourceRow> {
    try {
      yield* inner;
    } catch (e) {
      rejectHeaders(e);
      throw e;
    }
  }
  return { headers, rows: guarded() };
}

/** Read headers plus the first `limit` data rows. */
export async function previewFile(file: StoredFile, type: FileType, limit = 15): Promise<{ headers: string[]; rows: SourceRow[] }> {
  const s = streamRows(file, type);
  const rows: SourceRow[] = [];
  for await (const r of s.rows) {
    rows.push(r);
    if (rows.length >= limit) break;
  }
  await s.rows.return(undefined);
  // headers are always settled once the generator has produced a row or finished
  return { headers: await s.headers, rows };
}
