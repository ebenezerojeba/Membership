import { Schema } from "mongoose";
import { model } from "./util";

/**
 * Uploaded file bytes, stored in ≤4 MB chunks so large files can be sent from
 * the browser in several requests (serverless request bodies are limited).
 * Removed once the import completes or is cancelled.
 */
const ImportUploadChunkSchema = new Schema({
  jobId: { type: Schema.Types.ObjectId, required: true },
  index: { type: Number, required: true },
  size: { type: Number, required: true },
  data: { type: Buffer, required: true },
  createdAt: { type: Date, default: Date.now },
});
ImportUploadChunkSchema.index({ jobId: 1, index: 1 }, { unique: true });

export const ImportUploadChunk = model("ImportUploadChunk", ImportUploadChunkSchema);
