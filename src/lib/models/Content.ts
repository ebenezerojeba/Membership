import { Schema, Types, type InferSchemaType } from "mongoose";
import { model } from "./util";

const NewsPostSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true },
    excerpt: { type: String, default: "" },
    body: { type: String, default: "" },
    category: { type: String, default: "Announcement" },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
    publishedAt: Date,
    authorId: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    authorName: String,
  },
  { timestamps: true },
);
NewsPostSchema.index({ slug: 1 }, { unique: true });
NewsPostSchema.index({ status: 1, publishedAt: -1 });
export type NewsPostDoc = InferSchemaType<typeof NewsPostSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const NewsPost = model("NewsPost", NewsPostSchema);

const LeaderSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    position: { type: String, required: true, trim: true },
    bio: { type: String, default: "" },
    order: { type: Number, default: 0 },
    published: { type: Boolean, default: false },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "AdminUser" },
    verifiedAt: Date,
  },
  { timestamps: true },
);
LeaderSchema.index({ published: 1, order: 1 });
export type LeaderDoc = InferSchemaType<typeof LeaderSchema> & { _id: Types.ObjectId };
export const Leader = model("Leader", LeaderSchema);

const SiteSettingsSchema = new Schema(
  {
    key: { type: String, required: true, default: "site" },
    contact: {
      address: { type: String, default: "" },
      phone: { type: String, default: "" },
      email: { type: String, default: "" },
      hours: { type: String, default: "" },
    },
    about: {
      intro: { type: String, default: "" },
      mission: { type: String, default: "" },
      vision: { type: String, default: "" },
    },
    publicStats: {
      showTotal: { type: Boolean, default: true },
      showLgaBreakdown: { type: Boolean, default: true },
      showWardCounts: { type: Boolean, default: false },
      showTrend: { type: Boolean, default: true },
    },
    // public self-service check: off until the secretariat approves it
    membershipCheck: {
      enabled: { type: Boolean, default: false },
      notice: { type: String, default: "" },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: "AdminUser" },
  },
  { timestamps: true },
);
SiteSettingsSchema.index({ key: 1 }, { unique: true });
export type SiteSettingsDoc = InferSchemaType<typeof SiteSettingsSchema>;
export const SiteSettings = model("SiteSettings", SiteSettingsSchema);
