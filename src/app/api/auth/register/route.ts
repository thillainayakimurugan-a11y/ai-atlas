import { NextResponse } from "next/server";
import {
  createSessionToken,
  hashPassword,
  setAccountRegistryCookie,
  setSessionCookie,
} from "@/lib/auth";
import { createLocalUser, findLocalUserByEmail } from "@/lib/local-auth-store";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const clientId = getClientIdentifier(request);
    const rate = checkRateLimit(`register:${clientId}`, 15, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many registration attempts. Try again in ${rate.resetInSeconds}s.` },
        { status: 429 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid registration details." },
        { status: 400 }
      );
    }

    const { name, email, password } = parsed.data;
    const existing = findLocalUserByEmail(email);
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const user = createLocalUser({ name, email, passwordHash });

    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      preferences: user.preferences,
    });
    await setSessionCookie(token);
    await setAccountRegistryCookie({
      id: user.id,
      name: user.name,
      email: user.email,
      passwordHash: user.passwordHash,
    });

    return NextResponse.json(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          preferences: user.preferences,
        },
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to register account.",
      },
      { status: 500 }
    );
  }
}
