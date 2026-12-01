"use server";

import { requestInfo } from "@/lib/security/request";
import { checkMembership, issueToken, type CheckResult } from "@/lib/services/membership-check";

export type CheckState = { result?: CheckResult | { kind: "error" }; token: string; attempt: number };

export async function checkAction(prev: CheckState, formData: FormData): Promise<CheckState> {
  const attempt = (Number(prev?.attempt) || 0) + 1;
  try {
    const { ip } = await requestInfo();
    const result = await checkMembership(Object.fromEntries(formData), ip);
    return { result, token: issueToken(), attempt };
  } catch (e) {
    // never log what the visitor typed
    console.error("[membership-check]", e instanceof Error ? e.name : "error");
    return { result: { kind: "error" }, token: issueToken(), attempt };
  }
}
