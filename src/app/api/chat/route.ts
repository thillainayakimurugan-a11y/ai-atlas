import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { tryConnectToDatabase } from "@/lib/db";
import { resolveEffectiveLanguage } from "@/lib/language";
import { checkRateLimit } from "@/lib/rate-limit";
import { generateAtlasResponse } from "@/lib/services/ai";
import { chatRequestSchema } from "@/lib/validation";
import { Conversation } from "@/models/Conversation";
import { Memory } from "@/models/Memory";
import { Message } from "@/models/Message";
import { DEFAULT_USER_PREFERENCES } from "@/models/User";

function deriveConversationTitle(message: string): string {
  const cleaned = message.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 48) return cleaned;
  return `${cleaned.slice(0, 45).trim()}...`;
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rate = checkRateLimit(`chat:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Rate limit reached. Please wait ${rate.resetInSeconds}s.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid chat request." },
      { status: 400 }
    );
  }

  const { conversationId, message, language, forceWebSearch, clientHistory, attachments } =
    parsed.data;
  const prefs = user.preferences || DEFAULT_USER_PREFERENCES;
  const effectiveLang = resolveEffectiveLanguage(language || prefs.language, message);

  const attachmentMeta = (attachments || []).map((a) => ({
    name: a.name,
    mimeType: a.mimeType,
    size: a.size,
    extractedTextPreview: a.extractedText ? a.extractedText.slice(0, 300) : undefined,
  }));

  const attachmentsText = (attachments || [])
    .filter((a) => a.extractedText)
    .map((a) => `--- File: ${a.name} (${a.mimeType}) ---\n${a.extractedText}`)
    .join("\n\n");

  const dbConnected = await tryConnectToDatabase();
  if (!dbConnected) {
    const aiResult = await generateAtlasResponse({
      userMessage: message,
      history: clientHistory || [],
      memories: [],
      attachmentsText: attachmentsText || undefined,
      language: effectiveLang,
      forceWebSearch: Boolean(forceWebSearch && prefs.searchEnabled),
      toolContext: {
        permissions: prefs.toolPermissions,
        approvedByUser: false,
      },
    });

    const now = new Date().toISOString();
    const convId = conversationId || `local-${Date.now()}`;

    return NextResponse.json({
      conversation: {
        id: convId,
        title: deriveConversationTitle(message),
        lastMessagePreview: aiResult.reply.slice(0, 160),
        messageCount: 2,
        createdAt: now,
        updatedAt: now,
      },
      userMessage: {
        id: `local-u-${Date.now()}`,
        conversationId: convId,
        role: "user",
        content: message,
        languageDetected: effectiveLang,
        attachments: attachmentMeta,
        createdAt: now,
      },
      assistantMessage: {
        id: `local-a-${Date.now() + 1}`,
        conversationId: convId,
        role: "assistant",
        content: aiResult.reply,
        languageDetected: effectiveLang,
        provider: aiResult.provider,
        model: aiResult.model,
        citations: aiResult.citations,
        toolCalls: aiResult.toolCalls,
        createdAt: now,
      },
    });
  }

  let conversation = null;
  if (conversationId && mongoose.Types.ObjectId.isValid(conversationId)) {
    conversation = await Conversation.findOne({ _id: conversationId, userId: user.id });
  }
  if (!conversation) {
    conversation = await Conversation.create({
      userId: user.id,
      title: deriveConversationTitle(message),
      lastMessagePreview: message.slice(0, 140),
      messageCount: 0,
    });
  }

  const priorMessages = await Message.find({
    conversationId: conversation._id,
    userId: user.id,
  })
    .sort({ createdAt: 1 })
    .limit(20)
    .lean();

  const userMessageDoc = await Message.create({
    conversationId: conversation._id,
    userId: user.id,
    role: "user",
    content: message,
    languageDetected: effectiveLang,
    attachments: attachmentMeta,
  });

  const userMemories = prefs.memoryEnabled
    ? (
        await Memory.find({ userId: user.id })
          .sort({ createdAt: -1 })
          .limit(12)
          .lean()
      ).map((m) => `[${m.category}] ${m.content}`)
    : [];

  const aiResult = await generateAtlasResponse({
    userMessage: message,
    history: priorMessages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      })),
    memories: userMemories,
    attachmentsText: attachmentsText || undefined,
    language: effectiveLang,
    forceWebSearch: Boolean(forceWebSearch && prefs.searchEnabled),
    toolContext: {
      userId: user.id,
      conversationId: conversation._id.toString(),
      permissions: prefs.toolPermissions,
      approvedByUser: false,
    },
  });

  const assistantMessageDoc = await Message.create({
    conversationId: conversation._id,
    userId: user.id,
    role: "assistant",
    content: aiResult.reply,
    languageDetected: effectiveLang,
    provider: aiResult.provider,
    aiModel: aiResult.model,
    citations: aiResult.citations,
    toolCalls: aiResult.toolCalls,
  });

  if (conversation.messageCount === 0 && conversation.title === "New Conversation") {
    conversation.title = deriveConversationTitle(message);
  }
  conversation.lastMessagePreview = aiResult.reply.slice(0, 160);
  conversation.messageCount += 2;
  await conversation.save();

  return NextResponse.json({
    conversation: {
      id: conversation._id.toString(),
      title: conversation.title,
      lastMessagePreview: conversation.lastMessagePreview,
      messageCount: conversation.messageCount,
      createdAt: conversation.createdAt.toISOString(),
      updatedAt: conversation.updatedAt.toISOString(),
    },
    userMessage: {
      id: userMessageDoc._id.toString(),
      conversationId: conversation._id.toString(),
      role: userMessageDoc.role,
      content: userMessageDoc.content,
      languageDetected: userMessageDoc.languageDetected,
      attachments: userMessageDoc.attachments,
      createdAt: userMessageDoc.createdAt.toISOString(),
    },
    assistantMessage: {
      id: assistantMessageDoc._id.toString(),
      conversationId: conversation._id.toString(),
      role: assistantMessageDoc.role,
      content: assistantMessageDoc.content,
      languageDetected: assistantMessageDoc.languageDetected,
      provider: assistantMessageDoc.provider,
      model: assistantMessageDoc.aiModel,
      citations: assistantMessageDoc.citations,
      toolCalls: assistantMessageDoc.toolCalls,
      createdAt: assistantMessageDoc.createdAt.toISOString(),
    },
  });
}
