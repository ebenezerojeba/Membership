import { Schema, type InferSchemaType } from "mongoose";
import { model } from "./util";

const RoleSchema = new Schema(
  {
    key: { type: String, required: true },
    name: { type: String, required: true },
    description: String,
    permissions: { type: [String], default: [] },
    rank: { type: Number, default: 0 }, // higher = more privileged; users can only manage lower ranks
    system: { type: Boolean, default: true },
  },
  { timestamps: true },
);
RoleSchema.index({ key: 1 }, { unique: true });

export type RoleDoc = InferSchemaType<typeof RoleSchema>;
export const Role = model("Role", RoleSchema);
