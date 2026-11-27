import { Schema, Types, type InferSchemaType } from "mongoose";
import { model } from "./util";

const AuditLogSchema = new Schema({
  at: { type: Date, default: Date.now },
  actorId: { type: Schema.Types.ObjectId, ref: "AdminUser" },
  actorEmail: String,
  actorRole: String,
  action: { type: String, required: true },
  outcome: { type: String, enum: ["success", "failure", "denied"], default: "success" },
  targetType: String,
  targetId: String,
  summary: String,
  metadata: { type: Schema.Types.Mixed },
  ip: String,
  userAgent: String,
});
AuditLogSchema.index({ at: -1 });
AuditLogSchema.index({ actorId: 1, at: -1 });
AuditLogSchema.index({ action: 1, at: -1 });
AuditLogSchema.index({ targetType: 1, targetId: 1, at: -1 });

export type AuditLogDoc = InferSchemaType<typeof AuditLogSchema> & { _id: Types.ObjectId };
export const AuditLog = model("AuditLog", AuditLogSchema);
