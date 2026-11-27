import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError } from "@/lib/auth/guard";

export function handleError(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message, code: (e as HttpError & { code?: string }).code }, { status: e.status });
  if (e instanceof ZodError) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (e instanceof SyntaxError) return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  console.error("[imports]", e);
  return NextResponse.json({ error: "The import step failed. It can be retried safely from where it stopped." }, { status: 500 });
}
