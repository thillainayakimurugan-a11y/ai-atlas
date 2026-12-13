import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { AttachmentMetadata, Citation, ToolExecutionRecord } from "@/types/atlas";

export interface IMessage extends Document {
  _id: mongoose.Types.ObjectId;
  conversationId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  role: "user" | "assistant" | "system";
  content: string;
  languageDetected?: string;
  provider?: string;
  aiModel?: string;
  citations: Citation[];
  toolCalls: ToolExecutionRecord[];
  attachments: AttachmentMetadata[];
  createdAt: Date;
}

const CitationSchema = new Schema(
  {
    title: { type: String, required: true },
    url: { type: String, required: true },
    snippet: { type: String, default: "" },
    sourceType: {
      type: String,
      enum: ["web_verified", "webpage_extracted", "document"],
      default: "web_verified",
    },
  },
  { _id: false }
);

const ToolCallSchema = new Schema(
  {
    id: { type: String, required: true },
    toolName: { type: String, required: true },
    title: { type: String, required: true },
    status: {
      type: String,
      enum: ["pending_approval", "approved", "executed", "rejected", "failed"],
      required: true,
    },
    requiresApproval: { type: Boolean, default: false },
    args: { type: Schema.Types.Mixed, default: {} },
    output: { type: Schema.Types.Mixed },
    summary: { type: String },
    error: { type: String },
  },
  { _id: false }
);

const AttachmentSchema = new Schema(
  {
    name: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    extractedTextPreview: { type: String },
  },
  { _id: false }
);

const MessageSchema = new Schema<IMessage>(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    role: { type: String, enum: ["user", "assistant", "system"], required: true },
    content: { type: String, required: true },
    languageDetected: { type: String },
    provider: { type: String },
    aiModel: { type: String },
    citations: { type: [CitationSchema], default: [] },
    toolCalls: { type: [ToolCallSchema], default: [] },
    attachments: { type: [AttachmentSchema], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

MessageSchema.index({ conversationId: 1, createdAt: 1 });
MessageSchema.index({ userId: 1, content: "text" });

export const Message: Model<IMessage> =
  mongoose.models.Message || mongoose.model<IMessage>("Message", MessageSchema);
