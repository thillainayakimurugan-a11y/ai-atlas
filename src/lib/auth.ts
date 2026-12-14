import crypto from "crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { findLocalUserById } from "@/lib/local-auth-store";
import { DEFAULT_USER_PREFERENCES } from "@/models/User";
import type { AuthenticatedUserDTO, UserPreferences } from "@/types/atlas";

export const SESSION_COOKIE_NAME = "atlas_session";
export const ACCOUNT_COOKIE_NAME = "atlas_account";

function getJwtSecretBytes(): Uint8Array {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16 && !envSecret.includes("replace-with")) {
    return new TextEncoder().encode(envSecret);
  }
  // Deterministic deployment-consistent fallback so serverless instances share the same key
  const seed =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    "atlas-ai-local-session-signing-seed-v1";
  const digest = crypto.createHash("sha256").update(seed).digest();
  return new Uint8Array(digest);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  preferences: UserPreferences;
}

export interface AccountRegistryPayload {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
}

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    email: payload.email,
    name: payload.name,
    preferences: payload.preferences,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecretBytes());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes());
    if (!payload.sub || typeof payload.email !== "string") {
      return null;
    }
    const name = typeof payload.name === "string" ? payload.name : "User";
    const preferences =
      payload.preferences && typeof payload.preferences === "object"
        ? (payload.preferences as UserPreferences)
        : DEFAULT_USER_PREFERENCES;

    return {
      userId: payload.sub,
      email: payload.email,
      name,
      preferences,
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function setAccountRegistryCookie(account: AccountRegistryPayload): Promise<void> {
  const token = await new SignJWT({
    name: account.name,
    email: account.email,
    passwordHash: account.passwordHash,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(account.id)
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getJwtSecretBytes());

  const cookieStore = await cookies();
  cookieStore.set(ACCOUNT_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function getAccountFromCookie(): Promise<AccountRegistryPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCOUNT_COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes());
    if (
      !payload.sub ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.passwordHash !== "string"
    ) {
      return null;
    }
    return {
      id: payload.sub,
      name: payload.name,
      email: payload.email,
      passwordHash: payload.passwordHash,
    };
  } catch {
    return null;
  }
}

export async function getAuthenticatedUser(): Promise<AuthenticatedUserDTO | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const localUser = findLocalUserById(session.userId);
  if (localUser) {
    return {
      id: localUser.id,
      name: localUser.name,
      email: localUser.email,
      preferences: localUser.preferences,
    };
  }

  // Stateless serverless fallback: trust the signed HTTP-only JWT payload
  return {
    id: session.userId,
    name: session.name,
    email: session.email,
    preferences: session.preferences,
  };
}
