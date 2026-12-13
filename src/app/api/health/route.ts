import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/lib/db";
import { getEnvStatus } from "@/lib/env";
import type { SystemCapabilities } from "@/types/atlas";

export async function GET() {
  const env = getEnvStatus();
  const db = await checkDatabaseHealth();

  const activeAiProvider: SystemCapabilities["activeAiProvider"] =
    env.defaultProvider === "openai" && env.openaiConfigured
      ? "openai"
      : env.geminiConfigured
        ? "gemini"
        : env.openaiConfigured
          ? "openai"
          : "none";

  const webSearchProvider: SystemCapabilities["webSearchProvider"] = env.tavilyConfigured
    ? "tavily"
    : env.serperConfigured
      ? "serper"
      : "none";

  const capabilities: SystemCapabilities = {
    mongodbConfigured: env.mongodbUriValid,
    mongodbConnected: db.connected,
    geminiConfigured: env.geminiConfigured,
    openaiConfigured: env.openaiConfigured,
    openaiRealtimeReady: env.openaiConfigured,
    webSearchConfigured: env.tavilyConfigured || env.serperConfigured,
    webSearchProvider,
    playwrightAvailable: true,
    activeAiProvider,
  };

  return NextResponse.json({
    ok: true,
    capabilities,
    diagnostics: {
      mongodbIssue: db.error,
      jwtSecretConfigured: env.jwtSecretConfigured,
      geminiModel: env.geminiModel,
      openaiTextModel: env.openaiTextModel,
      openaiRealtimeModel: env.openaiRealtimeModel,
    },
  });
}
