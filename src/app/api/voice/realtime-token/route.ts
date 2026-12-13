import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getEnvStatus } from "@/lib/env";

export async function POST() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const env = getEnvStatus();
  if (!env.openaiConfigured) {
    return NextResponse.json(
      {
        error:
          "OpenAI Realtime Voice requires OPENAI_API_KEY in .env.local. Browser Web Speech voice remains active without an OpenAI key.",
      },
      { status: 400 }
    );
  }

  try {
    const voice = user?.preferences?.voiceGender === "male" ? "ash" : "alloy";
    const response = await fetch("https://api.openai.com/v1/realtime/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.openaiRealtimeModel,
        voice,
        instructions:
          "You are ATLAS, a calm, intelligent JARVIS-inspired personal AI assistant. Support both Tamil and English clearly. When appropriate or requested, respond in both Tamil and English. Be concise, accurate, and conversational.",
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        { error: `Failed to mint OpenAI Realtime session: ${errText.slice(0, 200)}` },
        { status: response.status }
      );
    }

    const sessionData = (await response.json()) as {
      client_secret?: { value?: string; expires_at?: number };
      model?: string;
      voice?: string;
    };

    return NextResponse.json({
      clientSecret: sessionData.client_secret?.value,
      expiresAt: sessionData.client_secret?.expires_at,
      model: sessionData.model || env.openaiRealtimeModel,
      voice: sessionData.voice || voice,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to initialize OpenAI Realtime session.",
      },
      { status: 500 }
    );
  }
}
