import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { tryConnectToDatabase } from "@/lib/db";
import { conversationPatchSchema } from "@/lib/validation";
import { Conversation } from "@/models/Conversation";
import { Message } from "@/models/Message";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (!(await tryConnectToDatabase())) {
    return NextResponse.json({ error: "Conversation stored locally." }, { status: 404 });
  }

  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid conversation ID." }, { status: 400 });
  }

  const conversation = await Conversation.findOne({ _id: id, userId: user.id }).lean();
  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  const messages = await Message.find({ conversationId: id, userId: user.id })
    .sort({ createdAt: 1 })
    .lean();

  return NextResponse.json({
    conversation: {
      id: conversation._id.toString(),
      title: conversation.title,
      lastMessagePreview: conversation.lastMessagePreview,
      messageCount: conversation.messageCount,
      createdAt: conversation.createdAt.toISOString(),
      updatedAt: conversation.updatedAt.toISOString(),
    },
    messages: messages.map((m) => ({
      id: m._id.toString(),
      conversationId: m.conversationId.toString(),
      role: m.role,
      content: m.content,
      languageDetected: m.languageDetected,
      provider: m.provider,
      model: m.aiModel,
      citations: m.citations,
      toolCalls: m.toolCalls,
      attachments: m.attachments,
      createdAt: m.createdAt.toISOString(),
    })),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (!(await tryConnectToDatabase())) {
    return NextResponse.json({ ok: true });
  }

  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid conversation ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = conversationPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid title." },
      { status: 400 }
    );
  }

  const updated = await Conversation.findOneAndUpdate(
    { _id: id, userId: user.id },
    { $set: { title: parsed.data.title } },
    { new: true }
  ).lean();

  if (!updated) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  return NextResponse.json({
    conversation: {
      id: updated._id.toString(),
      title: updated.title,
      lastMessagePreview: updated.lastMessagePreview,
      messageCount: updated.messageCount,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (!(await tryConnectToDatabase())) {
    return NextResponse.json({ ok: true });
  }

  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid conversation ID." }, { status: 400 });
  }

  const deleted = await Conversation.findOneAndDelete({ _id: id, userId: user.id });
  if (!deleted) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  await Message.deleteMany({ conversationId: id, userId: user.id });
  return NextResponse.json({ ok: true });
}
