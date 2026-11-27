import { Schema, Types, type InferSchemaType } from "mongoose";
import { model } from "./util";

/** Immutable record of each finished import (completed, failed or cancelled). */
const ImportHistorySchema = new Schema({
  jobId: { type: Schema.Types.ObjectId, ref: "ImportJob", required: true },
  fileName: String,
  fileHash: String,
  fileSize: Number,
  origin: String,
  policy: String,
  status: { type: String, required: true },
  actorId: { type: Schema.Types.ObjectId, ref: "AdminUser" },
  actorName: String,
  startedAt: Date,
  finishedAt: { type: Date, default: Date.now },
  durationMs: Number,
  rowsPerSecond: Number,
  summary: { type: Schema.Types.Mixed },
  result: { type: Schema.Types.Mixed },
  error: String,
});
ImportHistorySchema.index({ finishedAt: -1 });
ImportHistorySchema.index({ jobId: 1 });

export type ImportHistoryDoc = InferSchemaType<typeof ImportHistorySchema> & { _id: Types.ObjectId };
export const ImportHistory = model("ImportHistory", ImportHistorySchema);
