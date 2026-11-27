import { NextResponse } from "next/server";
import { apiUser, isResponse } from "@/lib/auth/guard";
import { putChunk, CHUNK_SIZE } from "@/lib/services/imports";
import { handleError } from "../../../_errors";

export const dynamic = "force-dynamic";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string; index: string }> }) {
  const user = await apiUser(req, "imports.create", { limit: { limit: 400, window: 60 }, bucket: "upload" });
  if (isResponse(user)) return user;
  const { id, index } = await params;
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > CHUNK_SIZE) return NextResponse.json({ error: "Chunk too large" }, { status: 413 });
  try {
    const buf = Buffer.from(await req.arrayBuffer());
    return NextResponse.json(await putChunk(user, id, Number(index), buf));
  } catch (e) {
    return handleError(e);
  }
}
