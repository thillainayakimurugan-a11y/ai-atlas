import { NextResponse } from "next/server";
import {
  createSessionToken,
  getAccountFromCookie,
  setAccountRegistryCookie,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { findLocalUserByEmail } from "@/lib/local-auth-store";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";
import { DEFAULT_USER_PREFERENCES } from "@/models/User";

export async function POST(request: Request) {
  try {
    const clientId = getClientIdentifier(request);
    const rate = checkRateLimit(`login:${clientId}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many login attempts. Try again in ${rate.resetInSeconds}s.` },
        { status: 429 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid login credentials." },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;
    const localUser = findLocalUserByEmail(email);
    const cookieAccount = await getAccountFromCookie();

    const matchedUser =
      localUser ||
      (cookieAccount && cookieAccount.email.toLowerCase() === email.toLowerCase()
        ? {
            id: cookieAccount.id,
            name: cookieAccount.name,
            email: cookieAccount.email,
            passwordHash: cookieAccount.passwordHash,
            preferences: DEFAULT_USER_PREFERENCES,
          }
        : null);

    if (!matchedUser) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(password, matchedUser.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const token = await createSessionToken({
      userId: matchedUser.id,
      email: matchedUser.email,
      name: matchedUser.name,
      preferences: matchedUser.preferences,
    });
    await setSessionCookie(token);
    await setAccountRegistryCookie({
      id: matchedUser.id,
      name: matchedUser.name,
      email: matchedUser.email,
      passwordHash: matchedUser.passwordHash,
    });

    return NextResponse.json({
      user: {
        id: matchedUser.id,
        name: matchedUser.name,
        email: matchedUser.email,
        preferences: matchedUser.preferences,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to sign in.",
      },
      { status: 500 }
    );
  }
}
