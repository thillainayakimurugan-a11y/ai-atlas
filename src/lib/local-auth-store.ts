import crypto from "crypto";
import fs from "fs";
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

const STORE_PATH = path.join(process.cwd(), ".atlas-users.json");

function readStore(): StoredLocalUser[] {
  try {
    if (!fs.existsSync(STORE_PATH)) return [];
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as StoredLocalUser[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStore(users: StoredLocalUser[]): void {
  fs.writeFileSync(STORE_PATH, JSON.stringify(users, null, 2), "utf8");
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
    // 24-hex ObjectId-compatible string so optional MongoDB persistence also works cleanly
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
