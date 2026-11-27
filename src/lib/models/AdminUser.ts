import { Schema, Types, type InferSchemaType } from "mongoose";
import { model } from "./util";

const AdminUserSchema = new Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true }, // Role.key
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    mustChangePassword: { type: Boolean, default: true },
    passwordChangedAt: Date,
    failedLoginCount: { type: Number, default: 0 },
    lockedUntil: Date,
    lastLoginAt: Date,
    lastLoginIp: String,
    createdBy: { type: Schema.Types.ObjectId, ref: "AdminUser" },
  },
  { timestamps: true },
);
AdminUserSchema.index({ email: 1 }, { unique: true });
AdminUserSchema.index({ role: 1 });

export type AdminUserDoc = InferSchemaType<typeof AdminUserSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const AdminUser = model("AdminUser", AdminUserSchema);
