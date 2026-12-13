import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IToolAuditLog extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  conversationId?: mongoose.Types.ObjectId;
  toolName: string;
  action: string;
  args: Record<string, unknown>;
  status: "pending_approval" | "approved" | "executed" | "rejected" | "failed";
  resultSummary?: string;
  createdAt: Date;
}

const ToolAuditLogSchema = new Schema<IToolAuditLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation" },
    toolName: { type: String, required: true },
    action: { type: String, required: true },
    args: { type: Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ["pending_approval", "approved", "executed", "rejected", "failed"],
      required: true,
    },
    resultSummary: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ToolAuditLogSchema.index({ userId: 1, createdAt: -1 });

export const ToolAuditLog: Model<IToolAuditLog> =
  mongoose.models.ToolAuditLog ||
  mongoose.model<IToolAuditLog>("ToolAuditLog", ToolAuditLogSchema);
