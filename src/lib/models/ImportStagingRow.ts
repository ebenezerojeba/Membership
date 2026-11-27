import { Schema } from "mongoose";
import { model } from "./util";

/** Validated rows waiting for administrator confirmation. Removed after commit. */
const ImportStagingRowSchema = new Schema({
  jobId: { type: Schema.Types.ObjectId, required: true },
  row: { type: Number, required: true },
  memberId: { type: String, required: true },
  doc: { type: Schema.Types.Mixed, required: true },
  rawChanged: { type: Schema.Types.Mixed },
  existing: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});
ImportStagingRowSchema.index({ jobId: 1, memberId: 1 }, { unique: true });
ImportStagingRowSchema.index({ jobId: 1, row: 1 });
ImportStagingRowSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 14 });

export const ImportStagingRow = model("ImportStagingRow", ImportStagingRowSchema);
