import { NextResponse } from "next/server";
import { apiUser, isResponse } from "@/lib/auth/guard";
import { handleError } from "./_errors";
import { createUploadJob } from "@/lib/services/imports";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await apiUser(req, "imports.create");
  if (isResponse(user)) return user;
  try {
    const body = await req.json();
    return NextResponse.json(await createUploadJob(user, body));
  } catch (e) {
    return handleError(e);
  }
}
