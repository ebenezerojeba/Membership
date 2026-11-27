import { Schema } from "mongoose";
import { model } from "./util";

/** Results of analytics aggregations over the members collection, with the time they were computed. */
const StatsSnapshotSchema = new Schema({
  key: { type: String, required: true },
  computedAt: { type: Date, required: true },
  durationMs: Number,
  data: { type: Schema.Types.Mixed, required: true },
});
StatsSnapshotSchema.index({ key: 1 }, { unique: true });

export const StatsSnapshot = model("StatsSnapshot", StatsSnapshotSchema);
