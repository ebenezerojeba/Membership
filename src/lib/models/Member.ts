import { Schema, Types, type InferSchemaType } from "mongoose";
import { model } from "./util";

const CorrectionSchema = new Schema(
  {
    field: { type: String, required: true },
    from: { type: Schema.Types.Mixed },
    to: { type: Schema.Types.Mixed },
    by: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    byName: String,
    reason: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const MemberSchema = new Schema(
  {
    memberId: { type: String, required: true, trim: true },
    firstName: { type: String, default: null },
    middleName: { type: String, default: null },
    lastName: { type: String, default: null },
    fullName: { type: String, default: "" },
    phone: { type: String, default: null }, // normalised 0XXXXXXXXXX, string — leading zero preserved
    state: { type: String, default: null },
    lga: { type: String, default: null },
    lgaCode: { type: String, default: null },
    ward: { type: String, default: null },
    wardCode: { type: String, default: null },
    registrationDate: { type: Date, default: null },
    searchTokens: { type: [String], default: [] },
    personKey: { type: String, default: null },
    status: { type: String, enum: ["active", "archived"], default: "active" },
    quality: {
      flags: { type: [String], default: [] },
      severity: { type: String, enum: ["ok", "info", "warning"], default: "ok" },
      isComplete: { type: Boolean, default: true },
      isValid: { type: Boolean, default: true },
      acknowledged: { type: [String], default: undefined },
      reviewedAt: Date,
      reviewedBy: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    },
    // Imported source data — kept distinct from administrative corrections.
    source: {
      jobId: { type: Schema.Types.ObjectId, ref: "ImportJob" },
      row: Number,
      importedAt: Date,
      // only fields whose raw value differs from the normalised value
      raw: { type: Schema.Types.Mixed, default: undefined },
    },
    corrections: { type: [CorrectionSchema], default: undefined },
    correctedFields: { type: [String], default: undefined },
  },
  { timestamps: true, minimize: true },
);

MemberSchema.index({ memberId: 1 }, { unique: true });
MemberSchema.index({ searchTokens: 1, lga: 1 });
MemberSchema.index({ lastName: 1, firstName: 1 });
MemberSchema.index({ firstName: 1 });
MemberSchema.index({ middleName: 1 });
MemberSchema.index({ lga: 1, ward: 1, lastName: 1, firstName: 1 });
MemberSchema.index({ lga: 1, lastName: 1, firstName: 1 });
MemberSchema.index({ lga: 1, ward: 1, registrationDate: -1 });
MemberSchema.index({ registrationDate: -1 });
MemberSchema.index({ state: 1, lga: 1 });
MemberSchema.index({ phone: 1 });
MemberSchema.index({ personKey: 1 });
MemberSchema.index({ "quality.flags": 1, lga: 1 });
MemberSchema.index({ "quality.acknowledged": 1 }, { sparse: true });
MemberSchema.index({ "source.jobId": 1 });

export type MemberDoc = InferSchemaType<typeof MemberSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const Member = model("Member", MemberSchema);
