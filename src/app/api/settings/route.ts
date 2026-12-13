import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { updateLocalUserPreferences } from "@/lib/local-auth-store";
import { preferencesUpdateSchema } from "@/lib/validation";
import { DEFAULT_USER_PREFERENCES } from "@/models/User";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  return NextResponse.json({ preferences: user.preferences || DEFAULT_USER_PREFERENCES });
}

export async function PATCH(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = preferencesUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid preferences payload." },
      { status: 400 }
    );
  }

  const currentPrefs = user.preferences || DEFAULT_USER_PREFERENCES;
  const nextPrefs = {
    ...currentPrefs,
    ...parsed.data,
    toolPermissions: {
      ...currentPrefs.toolPermissions,
      ...(parsed.data.toolPermissions || {}),
    },
  };

  const updated = updateLocalUserPreferences(user.id, nextPrefs);
  return NextResponse.json({
    preferences: updated?.preferences || nextPrefs,
  });
}
