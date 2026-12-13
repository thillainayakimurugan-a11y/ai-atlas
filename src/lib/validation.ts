import { z } from "zod";
import { SUPPORTED_LANGUAGE_CODES } from "@/types/atlas";

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
  password: z.string().min(1, "Password is required").max(128),
});

export const preferencesUpdateSchema = z.object({
  theme: z.enum(["dark", "light"]).optional(),
  language: z.enum(SUPPORTED_LANGUAGE_CODES).optional(),
  voiceGender: z.enum(["female", "male"]).optional(),
  voiceSpeed: z.number().min(0.6).max(1.8).optional(),
  voiceVolume: z.number().min(0).max(1).optional(),
  voiceProvider: z.enum(["browser", "openai_realtime"]).optional(),
  autoSpeak: z.boolean().optional(),
  searchEnabled: z.boolean().optional(),
  memoryEnabled: z.boolean().optional(),
  toolPermissions: z
    .object({
      web_search: z.boolean().optional(),
      webpage_extract: z.boolean().optional(),
      open_website: z.boolean().optional(),
      document_read: z.boolean().optional(),
      calculator: z.boolean().optional(),
      datetime: z.boolean().optional(),
      code_analysis: z.boolean().optional(),
      text_summarize: z.boolean().optional(),
      browser_automation: z.enum(["always_ask", "auto_safe", "disabled"]).optional(),
    })
    .optional(),
});

export const chatRequestSchema = z.object({
  conversationId: z.string().optional(),
  message: z.string().trim().min(1, "Message cannot be empty").max(16000),
  language: z.enum(SUPPORTED_LANGUAGE_CODES).optional(),
  forceWebSearch: z.boolean().optional(),
  clientHistory: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(16000),
      })
    )
    .max(20)
    .optional(),
  attachments: z
    .array(
      z.object({
        name: z.string().max(255),
        mimeType: z.string().max(120),
        size: z.number().nonnegative(),
        extractedText: z.string().max(60000).optional(),
      })
    )
    .max(5)
    .optional(),
});

export const conversationPatchSchema = z.object({
  title: z.string().trim().min(1).max(140),
});

export const memoryCreateSchema = z.object({
  content: z.string().trim().min(2).max(500),
  category: z.enum(["preference", "fact", "project", "instruction"]).default("fact"),
});

export const toolExecuteSchema = z.object({
  conversationId: z.string().optional(),
  toolName: z.enum([
    "web_search",
    "webpage_extract",
    "open_website",
    "calculator",
    "datetime",
    "text_summarize",
    "code_analysis",
    "browser_automation",
  ]),
  args: z.record(z.unknown()),
  approved: z.boolean().default(false),
});
