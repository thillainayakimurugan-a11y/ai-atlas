import { NextResponse } from "next/server";
import { createSessionToken, setSessionCookie, verifyPassword } from "@/lib/auth";
import { findLocalUserByEmail } from "@/lib/local-auth-store";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";

export async function POST(request: Request) {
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
  const user = findLocalUserByEmail(email);
  if (!user) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const token = await createSessionToken({
    userId: user.id,
    email: user.email,
  });
  await setSessionCookie(token);

  return NextResponse.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      preferences: user.preferences,
    },
  });
}
