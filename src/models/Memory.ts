import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IMemory extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  content: string;
  category: "preference" | "fact" | "project" | "instruction";
  sourceConversationId?: mongoose.Types.ObjectId;
  createdAt: Date;
}

const MemorySchema = new Schema<IMemory>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    content: { type: String, required: true, trim: true, maxlength: 500 },
    category: {
      type: String,
      enum: ["preference", "fact", "project", "instruction"],
      default: "fact",
    },
    sourceConversationId: { type: Schema.Types.ObjectId, ref: "Conversation" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

MemorySchema.index({ userId: 1, createdAt: -1 });

export const Memory: Model<IMemory> =
  mongoose.models.Memory || mongoose.model<IMemory>("Memory", MemorySchema);
