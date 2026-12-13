import mongoose from "mongoose";
import { getEnvStatus } from "@/lib/env";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  lastError: string | null;
}

declare global {
  var __atlasMongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global.__atlasMongooseCache ?? {
  conn: null,
  promise: null,
  lastError: null,
};
global.__atlasMongooseCache = cached;

export async function connectToDatabase(): Promise<typeof mongoose> {
  const envStatus = getEnvStatus();
  if (!envStatus.mongodbUriValid) {
    throw new Error(envStatus.mongodbIssue || "Invalid MONGODB_URI configuration.");
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    const uri = process.env.MONGODB_URI!.trim();
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 20000,
      })
      .then((mongooseInstance) => {
        cached.lastError = null;
        return mongooseInstance;
      })
      .catch((error: unknown) => {
        cached.promise = null;
        cached.conn = null;
        const rawMsg = error instanceof Error ? error.message : "Failed to connect to MongoDB.";
        const safeMsg = rawMsg.replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, "mongodb$1://***:***@");
        cached.lastError = safeMsg;
        throw new Error(`MongoDB connection failed: ${safeMsg}`);
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}

export async function tryConnectToDatabase(): Promise<boolean> {
  const envStatus = getEnvStatus();
  if (!envStatus.mongodbUriValid) {
    return false;
  }
  try {
    await connectToDatabase();
    return mongoose.connection.readyState === 1;
  } catch {
    return false;
  }
}

export async function checkDatabaseHealth(): Promise<{ connected: boolean; error: string | null }> {
  const envStatus = getEnvStatus();
  if (!envStatus.mongodbUriValid) {
    return { connected: false, error: envStatus.mongodbIssue };
  }
  try {
    await connectToDatabase();
    return { connected: mongoose.connection.readyState === 1, error: null };
  } catch (error: unknown) {
    return {
      connected: false,
      error: error instanceof Error ? error.message : "Database health check failed.",
    };
  }
}
