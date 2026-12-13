import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { tryConnectToDatabase } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { executeAtlasTool } from "@/lib/services/tools";
import { toolExecuteSchema } from "@/lib/validation";
import { DEFAULT_USER_PREFERENCES } from "@/models/User";

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rate = checkRateLimit(`tools:${user.id}`, 25, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Tool rate limit reached. Try again in ${rate.resetInSeconds}s.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = toolExecuteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid tool execution request." },
      { status: 400 }
    );
  }

  const dbConnected = await tryConnectToDatabase();
  const prefs = user.preferences || DEFAULT_USER_PREFERENCES;
  const record = await executeAtlasTool(parsed.data.toolName, parsed.data.args, {
    userId: dbConnected ? user.id : undefined,
    conversationId: dbConnected ? parsed.data.conversationId : undefined,
    permissions: prefs.toolPermissions,
    approvedByUser: parsed.data.approved,
  });

  return NextResponse.json({ toolCall: record });
}
