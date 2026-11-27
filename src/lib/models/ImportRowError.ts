import { Schema, Types, type InferSchemaType } from "mongoose";
import { model } from "./util";

/** Quarantined rows: preserved exactly as received, for review. Never auto-deleted. */
const ImportRowErrorSchema = new Schema(
  {
    jobId: { type: Schema.Types.ObjectId, ref: "ImportJob", required: true },
    fileName: String,
    row: { type: Number, required: true },
    memberId: String,
    issues: { type: [String], default: [] },
    raw: { type: Schema.Types.Mixed },
    status: { type: String, enum: ["open", "reviewed", "dismissed"], default: "open" },
    note: String,
    reviewedBy: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    reviewedAt: Date,
    createdAt: { type: Date, default: Date.now },
  },
);
ImportRowErrorSchema.index({ jobId: 1, row: 1 }, { unique: true });
ImportRowErrorSchema.index({ status: 1, createdAt: -1 });

export type ImportRowErrorDoc = InferSchemaType<typeof ImportRowErrorSchema> & { _id: Types.ObjectId };
export const ImportRowError = model("ImportRowError", ImportRowErrorSchema);
