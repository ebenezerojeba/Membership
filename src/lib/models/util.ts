import mongoose, { Model, Schema } from "mongoose";

/** Re-uses compiled models across hot reloads / warm serverless invocations. */
export function model<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T>) ?? mongoose.model<T>(name, schema);
}
