import { z } from "zod";
import { QUALITY_FLAGS } from "@/lib/import/normalize";

export const SORT_FIELDS = ["relevance", "lastName", "firstName", "memberId", "registrationDate", "lga", "ward"] as const;
export const SEARCH_FIELDS = ["any", "memberId", "firstName", "middleName", "lastName", "fullName"] as const;

const optStr = (max = 120) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal("").transform(() => undefined));

export const MemberSearchSchema = z.object({
  q: optStr(100),
  field: z.enum(SEARCH_FIELDS).default("any"),
  state: optStr(40),
  lga: optStr(60),
  ward: optStr(120),
  from: isoDate,
  to: isoDate,
  flag: z
    .string()
    .optional()
    .refine((v) => !v || v in QUALITY_FLAGS, "Unknown flag")
    .transform((v) => (v ? v : undefined)),
  severity: z.enum(["ok", "info", "warning"]).optional(),
  corrected: z
    .enum(["1", "0"])
    .optional(),
  sort: z.enum(SORT_FIELDS).optional(),
  dir: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(10).max(100).default(25),
});
export type MemberSearch = z.infer<typeof MemberSearchSchema>;

export const MemberUpdateSchema = z.object({
  expectedUpdatedAt: z.string().min(1),
  reason: z.string().trim().min(5, "Give a short reason for the correction (at least 5 characters)").max(500),
  changes: z
    .object({
      firstName: z.string().trim().max(60).optional(),
      middleName: z.string().trim().max(60).optional(),
      lastName: z.string().trim().max(60).optional(),
      phone: z.string().trim().max(20).optional(),
      lga: z.string().trim().max(60).optional(),
      ward: z.string().trim().max(120).optional(),
      registrationDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
        .optional(),
    })
    .strict(),
});
export type MemberUpdate = z.infer<typeof MemberUpdateSchema>;
