import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ISearchHistory extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  conversationId?: mongoose.Types.ObjectId;
  query: string;
  provider: string;
  results: Array<{ title: string; url: string; snippet: string }>;
  createdAt: Date;
}

const SearchResultItemSchema = new Schema(
  {
    title: { type: String, required: true },
    url: { type: String, required: true },
    snippet: { type: String, default: "" },
  },
  { _id: false }
);

const SearchHistorySchema = new Schema<ISearchHistory>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation" },
    query: { type: String, required: true, trim: true, maxlength: 300 },
    provider: { type: String, required: true },
    results: { type: [SearchResultItemSchema], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

SearchHistorySchema.index({ userId: 1, createdAt: -1 });

export const SearchHistory: Model<ISearchHistory> =
  mongoose.models.SearchHistory ||
  mongoose.model<ISearchHistory>("SearchHistory", SearchHistorySchema);
