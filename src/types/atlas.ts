export type OrbState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "searching"
  | "executing_tool";

export const SUPPORTED_LANGUAGE_CODES = ["ta_en", "auto", "en", "ta"] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGE_CODES)[number];

export type VoiceGender = "female" | "male";

export type VoiceProviderMode = "browser" | "openai_realtime";

export type ThemeMode = "dark" | "light";

export type ToolPermissionMode = "always_ask" | "auto_safe" | "disabled";

export interface ToolPermissions {
  web_search: boolean;
  webpage_extract: boolean;
  open_website: boolean;
  document_read: boolean;
  calculator: boolean;
  datetime: boolean;
  code_analysis: boolean;
  text_summarize: boolean;
  browser_automation: ToolPermissionMode;
}

export interface UserPreferences {
  theme: ThemeMode;
  language: SupportedLanguage;
  voiceGender: VoiceGender;
  voiceSpeed: number;
  voiceVolume: number;
  voiceProvider: VoiceProviderMode;
  autoSpeak: boolean;
  searchEnabled: boolean;
  memoryEnabled: boolean;
  toolPermissions: ToolPermissions;
}

export interface Citation {
  title: string;
  url: string;
  snippet: string;
  sourceType: "web_verified" | "webpage_extracted" | "document";
}

export interface ToolExecutionRecord {
  id: string;
  toolName: string;
  title: string;
  status: "pending_approval" | "approved" | "executed" | "rejected" | "failed";
  requiresApproval: boolean;
  args: Record<string, unknown>;
  output?: unknown;
  summary?: string;
  error?: string;
}

export interface AttachmentMetadata {
  name: string;
  mimeType: string;
  size: number;
  extractedTextPreview?: string;
}

export interface ChatMessageDTO {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system";
  content: string;
  languageDetected?: string;
  provider?: string;
  model?: string;
  citations?: Citation[];
  toolCalls?: ToolExecutionRecord[];
  attachments?: AttachmentMetadata[];
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SearchHistoryDTO {
  id: string;
  query: string;
  provider: string;
  results: Array<{ title: string; url: string; snippet: string }>;
  createdAt: string;
}

export interface MemoryDTO {
  id: string;
  content: string;
  category: "preference" | "fact" | "project" | "instruction";
  createdAt: string;
}

export interface AuthenticatedUserDTO {
  id: string;
  name: string;
  email: string;
  preferences: UserPreferences;
}

export interface SystemCapabilities {
  mongodbConfigured: boolean;
  mongodbConnected: boolean;
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  openaiRealtimeReady: boolean;
  webSearchConfigured: boolean;
  webSearchProvider: "tavily" | "serper" | "none";
  playwrightAvailable: boolean;
  activeAiProvider: "gemini" | "openai" | "none";
}
