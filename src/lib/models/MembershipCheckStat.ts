import { Schema } from "mongoose";
import { model } from "./util";

/** Daily totals of public membership checks. Deliberately holds nothing about who checked or whom. */
const MembershipCheckStatSchema = new Schema({
  day: { type: String, required: true },
  matched: { type: Number, default: 0 },
  unmatched: { type: Number, default: 0 },
  blocked: { type: Number, default: 0 },
});
MembershipCheckStatSchema.index({ day: 1 }, { unique: true });

export const MembershipCheckStat = model("MembershipCheckStat", MembershipCheckStatSchema);
