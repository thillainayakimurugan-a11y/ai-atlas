export interface EnvStatus {
  mongodbUriValid: boolean;
  mongodbIssue: string | null;
  jwtSecretConfigured: boolean;
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  tavilyConfigured: boolean;
  serperConfigured: boolean;
  defaultProvider: "auto" | "gemini" | "openai";
  geminiModel: string;
  openaiTextModel: string;
  openaiRealtimeModel: string;
  playwrightHeadless: boolean;
}

const PLACEHOLDER_PATTERNS = [
  "<username>",
  "<password>",
  "<db_password>",
  "<cluster-url>",
  "replace-with",
  "your_api_key",
  "your-api-key",
  "xxx",
];

function isNonPlaceholderValue(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return !PLACEHOLDER_PATTERNS.some((pattern) => lower.includes(pattern));
}

export function getEnvStatus(): EnvStatus {
  const mongoUri = process.env.MONGODB_URI?.trim() || "";
  let mongodbUriValid = false;
  let mongodbIssue: string | null = null;

  if (!mongoUri) {
    mongodbIssue = "MONGODB_URI is not set in environment variables.";
  } else if (!isNonPlaceholderValue(mongoUri)) {
    mongodbIssue =
      "MONGODB_URI still contains placeholder values (replace <db_password> / <username> / <password> with your real Atlas credentials).";
  } else if (!mongoUri.startsWith("mongodb://") && !mongoUri.startsWith("mongodb+srv://")) {
    mongodbIssue = "MONGODB_URI must start with mongodb:// or mongodb+srv://.";
  } else {
    mongodbUriValid = true;
  }

  const rawProvider = (process.env.AI_DEFAULT_PROVIDER || "auto").toLowerCase();
  const defaultProvider: "auto" | "gemini" | "openai" =
    rawProvider === "gemini" || rawProvider === "openai" ? rawProvider : "auto";

  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  return {
    mongodbUriValid,
    mongodbIssue,
    jwtSecretConfigured: isNonPlaceholderValue(process.env.JWT_SECRET),
    geminiConfigured: isNonPlaceholderValue(geminiKey),
    openaiConfigured: isNonPlaceholderValue(process.env.OPENAI_API_KEY),
    tavilyConfigured: isNonPlaceholderValue(process.env.TAVILY_API_KEY),
    serperConfigured: isNonPlaceholderValue(process.env.SERPER_API_KEY),
    defaultProvider,
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    openaiTextModel: process.env.OPENAI_TEXT_MODEL?.trim() || "gpt-4o-mini",
    openaiRealtimeModel: process.env.OPENAI_REALTIME_MODEL?.trim() || "gpt-4o-realtime-preview",
    playwrightHeadless: process.env.PLAYWRIGHT_HEADLESS !== "false",
  };
}
