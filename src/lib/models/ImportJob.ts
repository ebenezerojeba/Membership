import { Schema, Types, type InferSchemaType } from "mongoose";
import { model } from "./util";

export const IMPORT_POLICIES = ["skip_existing", "update_source"] as const;
export type ImportPolicy = (typeof IMPORT_POLICIES)[number];
export const IMPORT_STATUSES = ["uploading", "uploaded", "analyzing", "analyzed", "committing", "completed", "failed", "cancelled"] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

const ImportJobSchema = new Schema(
  {
    fileName: { type: String, required: true },
    fileHash: { type: String },
    fileSize: Number,
    fileType: { type: String, enum: ["csv", "xlsx"], required: true },
    origin: { type: String, enum: ["web", "cli"], required: true },
    storage: {
      kind: { type: String, enum: ["chunks", "local"], required: true },
      totalChunks: Number,
      localPath: String,
      chunksReceived: { type: Number, default: 0 },
      bytesReceived: { type: Number, default: 0 },
    },
    headers: { type: [String], default: [] },
    mapping: { type: Schema.Types.Mixed, default: {} },
    policy: { type: String, enum: IMPORT_POLICIES, default: "skip_existing" },
    status: { type: String, enum: IMPORT_STATUSES, default: "uploaded" },
    progress: {
      rowsRead: { type: Number, default: 0 },
      rowsCommitted: { type: Number, default: 0 },
      checkpointRow: { type: Number, default: 0 }, // last source row fully staged
      commitCheckpointRow: { type: Number, default: 0 }, // last staged row fully committed
      startedAt: Date,
      commitStartedAt: Date,
      updatedAt: Date,
    },
    lock: { owner: String, expiresAt: Date },
    summary: {
      totalRows: { type: Number, default: 0 },
      validRows: { type: Number, default: 0 },
      quarantinedRows: { type: Number, default: 0 },
      warningRows: { type: Number, default: 0 },
      completeRows: { type: Number, default: 0 },
      duplicateInFile: { type: Number, default: 0 },
      existingInDb: { type: Number, default: 0 },
      newRecords: { type: Number, default: 0 },
      flagCounts: { type: Schema.Types.Mixed, default: {} },
      missingCounts: { type: Schema.Types.Mixed, default: {} },
    },
    result: {
      inserted: { type: Number, default: 0 },
      updated: { type: Number, default: 0 },
      skippedExisting: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    createdByName: String,
    confirmedBy: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    confirmedAt: Date,
    completedAt: Date,
    error: String,
    retries: { type: Number, default: 0 },
  },
  { timestamps: true, minimize: false },
);
ImportJobSchema.index({ createdAt: -1 });
ImportJobSchema.index({ status: 1 });
ImportJobSchema.index({ fileHash: 1 });

export type ImportJobDoc = InferSchemaType<typeof ImportJobSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const ImportJob = model("ImportJob", ImportJobSchema);
