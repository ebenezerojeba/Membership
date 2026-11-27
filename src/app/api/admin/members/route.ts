import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { apiUser, isResponse, HttpError } from "@/lib/auth/guard";
import { LIMITS } from "@/lib/security/rate-limit";
import { searchMembers } from "@/lib/services/members";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await apiUser(req, "members.read", { limit: LIMITS.searchPerUser, bucket: "search" });
  if (isResponse(user)) return user;
  const params = Object.fromEntries(new URL(req.url).searchParams);
  try {
    const result = await searchMembers(user, params);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ZodError) return NextResponse.json({ error: "Invalid search parameters", issues: e.issues.map((i) => i.message) }, { status: 400 });
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
