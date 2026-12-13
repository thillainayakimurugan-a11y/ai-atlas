import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { tryConnectToDatabase } from "@/lib/db";
import { memoryCreateSchema } from "@/lib/validation";
import { Memory } from "@/models/Memory";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (!(await tryConnectToDatabase())) {
    return NextResponse.json({ memories: [] });
  }

  const memories = await Memory.find({ userId: user.id })
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();

  return NextResponse.json({
    memories: memories.map((m) => ({
      id: m._id.toString(),
      content: m.content,
      category: m.category,
      createdAt: m.createdAt.toISOString(),
    })),
  });
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (!(await tryConnectToDatabase())) {
    return NextResponse.json(
      { error: "Connect MongoDB in .env to persist memories." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = memoryCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid memory entry." },
      { status: 400 }
    );
  }

  const created = await Memory.create({
    userId: user.id,
    content: parsed.data.content,
    category: parsed.data.category,
  });

  return NextResponse.json(
    {
      memory: {
        id: created._id.toString(),
        content: created.content,
        category: created.category,
        createdAt: created.createdAt.toISOString(),
      },
    },
    { status: 201 }
  );
}

export async function DELETE(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (!(await tryConnectToDatabase())) {
    return NextResponse.json({ ok: true });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (id) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid memory ID." }, { status: 400 });
    }
    await Memory.findOneAndDelete({ _id: id, userId: user.id });
    return NextResponse.json({ ok: true });
  }

  await Memory.deleteMany({ userId: user.id });
  return NextResponse.json({ ok: true });
}
