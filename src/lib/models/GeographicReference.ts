import { Schema, Types, type InferSchemaType } from "mongoose";
import { model } from "./util";

const GeographicReferenceSchema = new Schema(
  {
    type: { type: String, enum: ["state", "lga", "ward", "lcda"], required: true },
    code: String,
    name: { type: String, required: true },
    displayName: String,
    slug: { type: String, required: true },
    parentLga: { type: String, default: "" }, // canonical LGA name for wards and LCDAs
    verificationStatus: { type: String, enum: ["verified", "pending_verification", "rejected"], default: "pending_verification" },
    source: String,
    notes: String,
    verifiedBy: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    verifiedAt: Date,
  },
  { timestamps: true },
);
GeographicReferenceSchema.index({ type: 1, parentLga: 1, slug: 1 }, { unique: true });

export type GeographicReferenceDoc = InferSchemaType<typeof GeographicReferenceSchema> & { _id: Types.ObjectId };
export const GeographicReference = model("GeographicReference", GeographicReferenceSchema);
