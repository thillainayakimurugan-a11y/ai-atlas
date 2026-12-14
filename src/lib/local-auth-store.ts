import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { DEFAULT_USER_PREFERENCES } from "@/models/User";
import type { UserPreferences } from "@/types/atlas";

export interface StoredLocalUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  preferences: UserPreferences;
  createdAt: string;
  updatedAt: string;
}

function resolveStorePath(): string {
  // Vercel serverless runs in read-only /var/task; use os.tmpdir() (/tmp) when cwd isn't writable
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), ".atlas-users.json");
  }
  const cwdPath = path.join(process.cwd(), ".atlas-users.json");
  try {
    fs.accessSync(process.cwd(), fs.constants.W_OK);
    return cwdPath;
  } catch {
    return path.join(os.tmpdir(), ".atlas-users.json");
  }
}

function readStore(): StoredLocalUser[] {
  try {
    const storePath = resolveStorePath();
    if (!fs.existsSync(storePath)) return [];
    const raw = fs.readFileSync(storePath, "utf8");
    const parsed = JSON.parse(raw) as StoredLocalUser[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStore(users: StoredLocalUser[]): void {
  try {
    const storePath = resolveStorePath();
    fs.writeFileSync(storePath, JSON.stringify(users, null, 2), "utf8");
  } catch {
    // Non-fatal on ephemeral / read-only environments; session JWT still persists state
  }
}

export function findLocalUserByEmail(email: string): StoredLocalUser | null {
  const normalized = email.trim().toLowerCase();
  return readStore().find((u) => u.email.toLowerCase() === normalized) || null;
}

export function findLocalUserById(id: string): StoredLocalUser | null {
  return readStore().find((u) => u.id === id) || null;
}

export function createLocalUser(input: {
  name: string;
  email: string;
  passwordHash: string;
}): StoredLocalUser {
  const users = readStore();
  const now = new Date().toISOString();
  const user: StoredLocalUser = {
    id: crypto.randomBytes(12).toString("hex"),
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    passwordHash: input.passwordHash,
    preferences: structuredClone(DEFAULT_USER_PREFERENCES),
    createdAt: now,
    updatedAt: now,
  };
  users.push(user);
  writeStore(users);
  return user;
}

export function updateLocalUserPreferences(
  userId: string,
  preferences: UserPreferences
): StoredLocalUser | null {
  const users = readStore();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx < 0) return null;
  users[idx] = {
    ...users[idx],
    preferences,
    updatedAt: new Date().toISOString(),
  };
  writeStore(users);
  return users[idx];
}
