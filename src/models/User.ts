import mongoose, { Schema, type Document, type Model } from "mongoose";
import { SUPPORTED_LANGUAGE_CODES, type UserPreferences } from "@/types/atlas";

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: "dark",
  language: "ta_en",
  voiceGender: "female",
  voiceSpeed: 1.0,
  voiceVolume: 1.0,
  voiceProvider: "browser",
  autoSpeak: true,
  searchEnabled: true,
  memoryEnabled: true,
  toolPermissions: {
    web_search: true,
    webpage_extract: true,
    open_website: true,
    document_read: true,
    calculator: true,
    datetime: true,
    code_analysis: true,
    text_summarize: true,
    browser_automation: "always_ask",
  },
};

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  preferences: UserPreferences;
  createdAt: Date;
  updatedAt: Date;
}

const ToolPermissionsSchema = new Schema(
  {
    web_search: { type: Boolean, default: true },
    webpage_extract: { type: Boolean, default: true },
    open_website: { type: Boolean, default: true },
    document_read: { type: Boolean, default: true },
    calculator: { type: Boolean, default: true },
    datetime: { type: Boolean, default: true },
    code_analysis: { type: Boolean, default: true },
    text_summarize: { type: Boolean, default: true },
    browser_automation: {
      type: String,
      enum: ["always_ask", "auto_safe", "disabled"],
      default: "always_ask",
    },
  },
  { _id: false }
);

const PreferencesSchema = new Schema(
  {
    theme: { type: String, enum: ["dark", "light"], default: "dark" },
    language: {
      type: String,
      enum: [...SUPPORTED_LANGUAGE_CODES],
      default: "ta_en",
    },
    voiceGender: { type: String, enum: ["female", "male"], default: "female" },
    voiceSpeed: { type: Number, min: 0.6, max: 1.8, default: 1.0 },
    voiceVolume: { type: Number, min: 0, max: 1, default: 1.0 },
    voiceProvider: {
      type: String,
      enum: ["browser", "openai_realtime"],
      default: "browser",
    },
    autoSpeak: { type: Boolean, default: true },
    searchEnabled: { type: Boolean, default: true },
    memoryEnabled: { type: Boolean, default: true },
    toolPermissions: { type: ToolPermissionsSchema, default: () => DEFAULT_USER_PREFERENCES.toolPermissions },
  },
  { _id: false }
);

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: { type: String, required: true },
    preferences: { type: PreferencesSchema, default: () => DEFAULT_USER_PREFERENCES },
  },
  { timestamps: true }
);

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", UserSchema);
