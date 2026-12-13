import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { tryConnectToDatabase } from "@/lib/db";
import { Conversation } from "@/models/Conversation";
import { Message } from "@/models/Message";

export async function GET(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (!(await tryConnectToDatabase())) {
    return NextResponse.json({ conversations: [] });
  }

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim();

  if (query) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");

    const matchingMessages = await Message.find({
      userId: user.id,
      content: regex,
    })
      .select("conversationId")
      .limit(50)
      .lean();

    const matchedConvIds = matchingMessages.map((m) => m.conversationId);

    const conversations = await Conversation.find({
      userId: user.id,
      $or: [{ title: regex }, { _id: { $in: matchedConvIds } }],
    })
      .sort({ updatedAt: -1 })
      .limit(40)
      .lean();

    return NextResponse.json({
      conversations: conversations.map((c) => ({
        id: c._id.toString(),
        title: c.title,
        lastMessagePreview: c.lastMessagePreview,
        messageCount: c.messageCount,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      })),
    });
  }

  const conversations = await Conversation.find({ userId: user.id })
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();

  return NextResponse.json({
    conversations: conversations.map((c) => ({
      id: c._id.toString(),
      title: c.title,
      lastMessagePreview: c.lastMessagePreview,
      messageCount: c.messageCount,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
  });
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (!(await tryConnectToDatabase())) {
    const now = new Date().toISOString();
    return NextResponse.json(
      {
        conversation: {
          id: `local-${Date.now()}`,
          title: "New Conversation",
          lastMessagePreview: "",
          messageCount: 0,
          createdAt: now,
          updatedAt: now,
        },
      },
      { status: 201 }
    );
  }

  let title = "New Conversation";
  try {
    const body = (await request.json()) as { title?: string };
    if (body?.title?.trim()) {
      title = body.title.trim().slice(0, 140);
    }
  } catch {
    // Use default title
  }

  const conversation = await Conversation.create({
    userId: user.id,
    title,
    lastMessagePreview: "",
    messageCount: 0,
  });

  return NextResponse.json(
    {
      conversation: {
        id: conversation._id.toString(),
        title: conversation.title,
        lastMessagePreview: conversation.lastMessagePreview,
        messageCount: conversation.messageCount,
        createdAt: conversation.createdAt.toISOString(),
        updatedAt: conversation.updatedAt.toISOString(),
      },
    },
    { status: 201 }
  );
}

export async function DELETE() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (await tryConnectToDatabase()) {
    await Message.deleteMany({ userId: user.id });
    await Conversation.deleteMany({ userId: user.id });
  }

  return NextResponse.json({ ok: true });
}
