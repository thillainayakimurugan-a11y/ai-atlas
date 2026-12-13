"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AnimatePresence, motion } from "framer-motion";
import {
  AudioWaveform,
  Check,
  Edit3,
  ExternalLink,
  Globe,
  History,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from "lucide-react";
import { AtlasOrbCanvas } from "@/components/orb/AtlasOrbCanvas";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { ToolsPanel } from "@/components/tools/ToolsPanel";
import { useVoiceEngine } from "@/components/voice/useVoiceEngine";
import type {
  AuthenticatedUserDTO,
  ChatMessageDTO,
  ConversationDTO,
  OrbState,
  SearchHistoryDTO,
  SupportedLanguage,
  SystemCapabilities,
  ToolExecutionRecord,
  UserPreferences,
} from "@/types/atlas";

interface UploadedAttachmentPayload {
  name: string;
  mimeType: string;
  size: number;
  extractedText?: string;
  extractedTextPreview?: string;
}

interface ChatMessageUI extends ChatMessageDTO {
  failed?: boolean;
  errorText?: string;
}

const LOCAL_CONVS_KEY = "atlas_local_conversations_v1";
const LOCAL_MSGS_KEY = "atlas_local_messages_v1";

function readLocalConversations(): ConversationDTO[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_CONVS_KEY);
    return raw ? (JSON.parse(raw) as ConversationDTO[]) : [];
  } catch {
    return [];
  }
}

function writeLocalConversations(list: ConversationDTO[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_CONVS_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalMessagesMap(): Record<string, ChatMessageUI[]> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_MSGS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, ChatMessageUI[]>) : {};
  } catch {
    return {};
  }
}

function writeLocalMessagesForConv(convId: string, msgs: ChatMessageUI[]) {
  if (typeof window === "undefined") return;
  try {
    const map = readLocalMessagesMap();
    map[convId] = msgs;
    window.localStorage.setItem(LOCAL_MSGS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function deleteLocalConversationData(convId?: string) {
  if (typeof window === "undefined") return;
  try {
    if (!convId) {
      window.localStorage.removeItem(LOCAL_CONVS_KEY);
      window.localStorage.removeItem(LOCAL_MSGS_KEY);
      return;
    }
    const nextConvs = readLocalConversations().filter((c) => c.id !== convId);
    writeLocalConversations(nextConvs);
    const map = readLocalMessagesMap();
    delete map[convId];
    window.localStorage.setItem(LOCAL_MSGS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

interface AtlasWorkspaceProps {
  user: AuthenticatedUserDTO;
  capabilities: SystemCapabilities | null;
  onUserUpdate: (user: AuthenticatedUserDTO) => void;
  onLoggedOut: () => void;
}

export function AtlasWorkspace({
  user,
  capabilities,
  onUserUpdate,
  onLoggedOut,
}: AtlasWorkspaceProps) {
  const [preferences, setPreferences] = useState<UserPreferences>(user.preferences);
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatMessageUI[]>([]);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryDTO[]>([]);
  const [sidebarTab, setSidebarTab] = useState<"chats" | "searches">("chats");
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [input, setInput] = useState("");
  const [forceWebSearch, setForceWebSearch] = useState(false);
  const [attachments, setAttachments] = useState<UploadedAttachmentPayload[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [processingPhase, setProcessingPhase] = useState<
    "idle" | "thinking" | "searching" | "executing_tool"
  >("idle");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [toolsOpen, setToolsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [voiceModeOpen, setVoiceModeOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync theme to document root
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", preferences.theme);
  }, [preferences.theme]);

  const loadConversations = useCallback(async (query = "") => {
    const q = query.trim();
    const url = q ? `/api/conversations?q=${encodeURIComponent(q)}` : "/api/conversations";
    let serverConvs: ConversationDTO[] = [];
    try {
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as { conversations: ConversationDTO[] };
        serverConvs = data.conversations || [];
      }
    } catch {
      // Fallback to local conversations
    }
    const localConvs = readLocalConversations().filter((c) => {
      if (!q) return true;
      const lower = q.toLowerCase();
      if (c.title.toLowerCase().includes(lower)) return true;
      const localMsgs = readLocalMessagesMap()[c.id] || [];
      return localMsgs.some((m) => m.content.toLowerCase().includes(lower));
    });
    const seen = new Set(serverConvs.map((c) => c.id));
    const merged = [...serverConvs, ...localConvs.filter((c) => !seen.has(c.id))];
    setConversations(merged);
  }, []);

  const loadSearchHistory = useCallback(async () => {
    const res = await fetch("/api/search");
    if (res.ok) {
      const data = (await res.json()) as { history: SearchHistoryDTO[] };
      setSearchHistory(data.history || []);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initWorkspaceData() {
      const [convRes, searchRes] = await Promise.all([
        fetch("/api/conversations").catch(() => null),
        fetch("/api/search").catch(() => null),
      ]);
      if (!active) return;
      let serverConvs: ConversationDTO[] = [];
      if (convRes?.ok) {
        const data = (await convRes.json()) as { conversations: ConversationDTO[] };
        serverConvs = data.conversations || [];
      }
      const localConvs = readLocalConversations();
      const seen = new Set(serverConvs.map((c) => c.id));
      if (active) {
        setConversations([...serverConvs, ...localConvs.filter((c) => !seen.has(c.id))]);
      }
      if (searchRes?.ok) {
        const data = (await searchRes.json()) as { history: SearchHistoryDTO[] };
        if (active) setSearchHistory(data.history || []);
      }
    }
    void initWorkspaceData();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadConversations(chatSearchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [chatSearchQuery, loadConversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const sendMessage = useCallback(
    async (overrideText?: string, replaceFailedMsgId?: string) => {
      const text = (overrideText ?? input).trim();
      if (!text || sending) return;

      setErrorBanner(null);
      setSending(true);
      setProcessingPhase(forceWebSearch ? "searching" : "thinking");
      if (!overrideText) setInput("");

      const optimisticUserMsg: ChatMessageUI = {
        id: `temp-${Date.now()}`,
        conversationId: activeConversationId || "pending",
        role: "user",
        content: text,
        attachments: attachments.map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          size: a.size,
          extractedTextPreview: a.extractedTextPreview,
        })),
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== replaceFailedMsgId),
        optimisticUserMsg,
      ]);

      const historySnapshot = messages
        .filter((m) => !m.failed && (m.role === "user" || m.role === "assistant"))
        .slice(-14)
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        }));

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: activeConversationId,
            message: text,
            language: preferences.language,
            forceWebSearch,
            clientHistory: historySnapshot,
            attachments: attachments.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              size: a.size,
              extractedText: a.extractedText,
            })),
          }),
        });

        const data = (await res.json()) as {
          conversation?: ConversationDTO;
          userMessage?: ChatMessageDTO;
          assistantMessage?: ChatMessageDTO;
          error?: string;
        };

        if (!res.ok || !data.assistantMessage || !data.userMessage || !data.conversation) {
          const errMsg = data.error || "Failed to generate response.";
          setErrorBanner(errMsg);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === optimisticUserMsg.id ? { ...m, failed: true, errorText: errMsg } : m
            )
          );
          return;
        }

        const resolvedConvId =
          activeConversationId?.startsWith("local-") && data.conversation.id.startsWith("local-")
            ? activeConversationId
            : data.conversation.id;

        const savedUserMsg: ChatMessageUI = {
          ...data.userMessage,
          conversationId: resolvedConvId,
        };
        const savedAssistantMsg: ChatMessageUI = {
          ...data.assistantMessage,
          conversationId: resolvedConvId,
        };

        const nextMessages: ChatMessageUI[] = [
          ...messages.filter((m) => m.id !== replaceFailedMsgId && m.id !== optimisticUserMsg.id),
          savedUserMsg,
          savedAssistantMsg,
        ];

        setActiveConversationId(resolvedConvId);
        setAttachments([]);
        setMessages(nextMessages);

        if (resolvedConvId.startsWith("local-")) {
          const existingLocal = readLocalConversations();
          const prevConv = existingLocal.find((c) => c.id === resolvedConvId);
          const updatedConv: ConversationDTO = {
            id: resolvedConvId,
            title: prevConv?.title || data.conversation.title,
            lastMessagePreview: savedAssistantMsg.content.slice(0, 160),
            messageCount: nextMessages.length,
            createdAt: prevConv?.createdAt || data.conversation.createdAt,
            updatedAt: new Date().toISOString(),
          };
          const nextLocal = [
            updatedConv,
            ...existingLocal.filter((c) => c.id !== resolvedConvId),
          ];
          writeLocalConversations(nextLocal);
          writeLocalMessagesForConv(resolvedConvId, nextMessages);
        }

        loadConversations(chatSearchQuery);
        if (
          data.assistantMessage.toolCalls?.some((t) => t.toolName === "web_search")
        ) {
          loadSearchHistory();
        }

        return data.assistantMessage;
      } catch {
        const errMsg = "Network error communicating with ATLAS AI.";
        setErrorBanner(errMsg);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === optimisticUserMsg.id ? { ...m, failed: true, errorText: errMsg } : m
          )
        );
      } finally {
        setSending(false);
        setProcessingPhase("idle");
      }
      return undefined;
    },
    [
      activeConversationId,
      attachments,
      chatSearchQuery,
      forceWebSearch,
      input,
      loadConversations,
      loadSearchHistory,
      messages,
      preferences.language,
      sending,
    ]
  );

  // Ref to handle voice auto-speak without circular hook dependency
  const autoSpeakRef = useRef<(msg: ChatMessageDTO | undefined) => void>(() => {});

  const voice = useVoiceEngine({
    language: preferences.language,
    voiceGender: preferences.voiceGender,
    voiceSpeed: preferences.voiceSpeed,
    voiceVolume: preferences.voiceVolume,
    voiceProvider: preferences.voiceProvider,
    autoSpeak: preferences.autoSpeak,
    onFinalTranscript: async (transcript) => {
      const reply = await sendMessage(transcript);
      autoSpeakRef.current(reply);
    },
  });

  useEffect(() => {
    autoSpeakRef.current = (msg) => {
      if (msg && preferences.autoSpeak && !voice.isMuted) {
        voice.speak(msg.content, (msg.languageDetected as SupportedLanguage) || preferences.language);
      }
    };
  }, [preferences.autoSpeak, preferences.language, voice]);

  const handleSendFromUI = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const reply = await sendMessage();
    if (reply && preferences.autoSpeak && voiceModeOpen && !voice.isMuted) {
      voice.speak(reply.content, (reply.languageDetected as SupportedLanguage) || preferences.language);
    }
  };

  const selectConversation = async (id: string) => {
    setErrorBanner(null);
    if (id.startsWith("local-")) {
      const localMsgs = readLocalMessagesMap()[id] || [];
      setActiveConversationId(id);
      setMessages(localMsgs);
      setSidebarOpen(false);
      return;
    }
    const res = await fetch(`/api/conversations/${id}`);
    if (res.ok) {
      const data = (await res.json()) as {
        conversation: ConversationDTO;
        messages: ChatMessageDTO[];
      };
      setActiveConversationId(data.conversation.id);
      setMessages(data.messages || []);
      setSidebarOpen(false);
    }
  };

  const handleNewChat = () => {
    setActiveConversationId(undefined);
    setMessages([]);
    setAttachments([]);
    setErrorBanner(null);
    setSidebarOpen(false);
  };

  const handleRenameConversation = async (id: string) => {
    const clean = renameDraft.trim();
    if (!clean) {
      setRenamingId(null);
      return;
    }
    if (id.startsWith("local-")) {
      const nextLocal = readLocalConversations().map((c) =>
        c.id === id ? { ...c, title: clean } : c
      );
      writeLocalConversations(nextLocal);
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: clean } : c))
      );
      setRenamingId(null);
      return;
    }
    const res = await fetch(`/api/conversations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: clean }),
    });
    if (res.ok) {
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: clean } : c))
      );
    }
    setRenamingId(null);
  };

  const handleDeleteConversation = async (id: string) => {
    if (id.startsWith("local-")) {
      deleteLocalConversationData(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        handleNewChat();
      }
      return;
    }
    const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    if (res.ok) {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        handleNewChat();
      }
    }
  };

  const handleResendUserMessage = async (msg: ChatMessageUI) => {
    if (sending) return;
    const reply = await sendMessage(msg.content, msg.failed ? msg.id : undefined);
    if (reply && preferences.autoSpeak && voiceModeOpen && !voice.isMuted) {
      voice.speak(reply.content, (reply.languageDetected as SupportedLanguage) || preferences.language);
    }
  };

  const handleRegenerateAssistantMessage = async (assistantIndex: number) => {
    if (sending) return;
    for (let i = assistantIndex - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === "user") {
        const reply = await sendMessage(messages[i].content);
        if (reply && preferences.autoSpeak && voiceModeOpen && !voice.isMuted) {
          voice.speak(
            reply.content,
            (reply.languageDetected as SupportedLanguage) || preferences.language
          );
        }
        return;
      }
    }
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setErrorBanner(null);
    try {
      for (const file of Array.from(files).slice(0, 3)) {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const data = (await res.json()) as {
          attachment?: UploadedAttachmentPayload;
          error?: string;
        };
        if (!res.ok || !data.attachment) {
          setErrorBanner(data.error || `Failed to process ${file.name}`);
        } else {
          setAttachments((prev) => [...prev.slice(-4), data.attachment!]);
        }
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSavePreferences = async (next: UserPreferences) => {
    setPreferences(next);
    onUserUpdate({ ...user, preferences: next });
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
    if (res.ok) {
      const data = (await res.json()) as { preferences: UserPreferences };
      setPreferences(data.preferences);
      onUserUpdate({ ...user, preferences: data.preferences });
    }
  };

  const handleApproveBrowserTool = async (
    messageId: string,
    toolCall: ToolExecutionRecord,
    approve: boolean
  ) => {
    if (!approve) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                toolCalls: m.toolCalls?.map((tc) =>
                  tc.id === toolCall.id
                    ? { ...tc, status: "rejected", summary: "Rejected by user." }
                    : tc
                ),
              }
            : m
        )
      );
      return;
    }

    setProcessingPhase("executing_tool");
    try {
      const res = await fetch("/api/tools/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: activeConversationId,
          toolName: toolCall.toolName,
          args: toolCall.args,
          approved: true,
        }),
      });
      const data = (await res.json()) as { toolCall?: ToolExecutionRecord };
      if (res.ok && data.toolCall) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  toolCalls: m.toolCalls?.map((tc) =>
                    tc.id === toolCall.id ? data.toolCall! : tc
                  ),
                }
              : m
          )
        );
      }
    } finally {
      setProcessingPhase("idle");
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    onLoggedOut();
  };

  const orbState: OrbState = voice.isListening
    ? "listening"
    : voice.isSpeaking
      ? "speaking"
      : processingPhase !== "idle"
        ? processingPhase
        : "idle";

  const isLight = preferences.theme === "light";

  return (
    <div className="atlas-grid-bg flex h-screen w-full overflow-hidden">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/55 lg:hidden"
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`atlas-glass-strong fixed inset-y-0 left-0 z-40 flex w-76 flex-col border-r transition-transform duration-300 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-amber-400/20 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 via-rose-500 to-fuchsia-600 text-white shadow-md shadow-amber-500/25">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-wide">ATLAS AI</p>
              <p className="text-[10px] uppercase tracking-widest text-amber-400">
                JARVIS Core
              </p>
            </div>
          </div>
          <button
            onClick={handleNewChat}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-400/15 px-2.5 py-1.5 text-xs font-medium text-amber-400 ring-1 ring-amber-400/30 hover:bg-amber-400/25"
          >
            <Plus className="h-3.5 w-3.5" /> New
          </button>
        </div>

        {/* Search Conversations */}
        <div className="p-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={chatSearchQuery}
              onChange={(e) => setChatSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              className={`w-full rounded-xl border py-2 pl-8 pr-3 text-xs outline-none focus:border-amber-400 ${
                isLight
                  ? "border-slate-300 bg-white text-slate-900"
                  : "border-slate-700/70 bg-slate-950/70 text-slate-100"
              }`}
            />
          </div>

          <div className="mt-2.5 flex rounded-lg border border-slate-700/40 bg-slate-950/30 p-0.5 text-[11px]">
            <button
              onClick={() => setSidebarTab("chats")}
              className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 font-medium transition ${
                sidebarTab === "chats"
                  ? "bg-amber-400/20 text-amber-400"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" /> Recent Chats
            </button>
            <button
              onClick={() => setSidebarTab("searches")}
              className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 font-medium transition ${
                sidebarTab === "searches"
                  ? "bg-amber-400/20 text-amber-400"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <History className="h-3.5 w-3.5" /> Web Searches
            </button>
          </div>
        </div>

        {/* Sidebar List */}
        <div className="flex-1 space-y-1 overflow-y-auto px-3 pb-3">
          {sidebarTab === "chats" ? (
            conversations.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-slate-400">
                No conversations yet. Say hello to ATLAS!
              </p>
            ) : (
              conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between rounded-xl px-3 py-2 text-xs transition ${
                    activeConversationId === conv.id
                      ? "bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30"
                      : isLight
                        ? "text-slate-700 hover:bg-slate-200/70"
                        : "text-slate-300 hover:bg-slate-800/60"
                  }`}
                >
                  {renamingId === conv.id ? (
                    <div className="flex flex-1 items-center gap-1">
                      <input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleRenameConversation(conv.id);
                          if (e.key === "Escape") setRenamingId(null);
                        }}
                        className="w-full rounded bg-slate-900 px-2 py-1 text-xs text-white outline-none ring-1 ring-amber-400"
                      />
                      <button
                        onClick={() => handleRenameConversation(conv.id)}
                        className="text-emerald-400"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        onClick={() => selectConversation(conv.id)}
                        className="flex-1 truncate text-left font-medium"
                      >
                        {conv.title}
                      </button>
                      <div className="ml-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                        <button
                          onClick={() => {
                            setRenamingId(conv.id);
                            setRenameDraft(conv.title);
                          }}
                          title="Rename chat"
                          className="rounded p-1 hover:text-amber-400"
                        >
                          <Edit3 className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => handleDeleteConversation(conv.id)}
                          title="Delete chat"
                          className="rounded p-1 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))
            )
          ) : searchHistory.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-slate-400">
              No live web searches recorded yet.
            </p>
          ) : (
            searchHistory.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800/70 bg-slate-950/40 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-amber-300">{item.query}</span>
                  <span className="text-[10px] uppercase text-slate-500">
                    {item.provider}
                  </span>
                </div>
                <div className="mt-1.5 space-y-1">
                  {item.results.slice(0, 2).map((r) => (
                    <a
                      key={r.url}
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 truncate text-[11px] text-slate-400 hover:text-amber-300"
                    >
                      <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                      <span className="truncate">{r.title}</span>
                    </a>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Sidebar Footer Actions */}
        <div className="space-y-1.5 border-t border-amber-400/20 p-3 text-xs">
          <button
            onClick={() => setToolsOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-amber-400/10"
          >
            <Wrench className="h-4 w-4 text-amber-400" />
            <span>AI Agent Tools & Playwright</span>
          </button>
          <button
            onClick={() => setSettingsOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-amber-400/10"
          >
            <Settings className="h-4 w-4 text-amber-400" />
            <span>Settings, Voice & Memory</span>
          </button>
          {conversations.length > 0 && (
            <button
              onClick={async () => {
                await fetch("/api/conversations", { method: "DELETE" });
                deleteLocalConversationData();
                setConversations([]);
                handleNewChat();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-rose-400 hover:bg-rose-500/10"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear Chat History</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="atlas-glass flex items-center justify-between border-b border-amber-400/20 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-1.5 hover:bg-amber-400/10 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2.5">
              <AtlasOrbCanvas state={orbState} audioLevel={voice.audioLevel} size="sm" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold tracking-wide">ATLAS</span>
                  <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-400">
                    {capabilities?.activeAiProvider === "gemini"
                      ? "Gemini Active"
                      : capabilities?.activeAiProvider === "openai"
                        ? "OpenAI Active"
                        : "AI Key Needed"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {capabilities?.webSearchConfigured
                    ? `Live Search: ${capabilities.webSearchProvider}`
                    : "Web Search: Unconfigured"}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={preferences.language}
              onChange={(e) =>
                handleSavePreferences({
                  ...preferences,
                  language: e.target.value as SupportedLanguage,
                })
              }
              aria-label="Select assistant language"
              className={`rounded-lg border px-2.5 py-1.5 text-xs outline-none ${
                isLight
                  ? "border-slate-300 bg-white text-slate-800"
                  : "border-slate-700 bg-slate-900/80 text-slate-200"
              }`}
            >
              <option value="ta_en">Both (Tamil &amp; English)</option>
              <option value="auto">Auto (Match Question)</option>
              <option value="en">English Only</option>
              <option value="ta">Tamil Only (தமிழ்)</option>
            </select>

            <button
              onClick={() =>
                handleSavePreferences({
                  ...preferences,
                  theme: preferences.theme === "dark" ? "light" : "dark",
                })
              }
              className="rounded-lg border border-slate-700/60 p-2 hover:bg-amber-400/10"
              title="Toggle Dark / Light Theme"
            >
              {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-300" />}
            </button>

            <button
              onClick={() => setSettingsOpen(true)}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-700/60 px-3 py-1.5 text-xs hover:bg-amber-400/10 sm:inline-flex"
            >
              <span className="max-w-24 truncate font-medium">{user.name}</span>
              <Settings className="h-3.5 w-3.5 text-amber-400" />
            </button>

            <button
              onClick={handleLogout}
              className="rounded-lg border border-slate-700/60 p-2 text-slate-400 hover:border-rose-500/40 hover:text-rose-400"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Center Conversation Feed */}
        <main className="relative flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto flex max-w-4xl flex-col gap-5">
            {messages.length === 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col items-center py-6 text-center"
              >
                <AtlasOrbCanvas state={orbState} audioLevel={voice.audioLevel} size="lg" />
                <h2
                  className={`mt-4 bg-gradient-to-r bg-clip-text text-2xl font-bold tracking-tight text-transparent sm:text-3xl ${
                    isLight
                      ? "from-amber-600 via-rose-600 to-violet-700"
                      : "from-amber-200 via-rose-300 to-fuchsia-400"
                  }`}
                >
                  Good to see you, {user.name.split(" ")[0]}.
                </h2>
                <p className="mt-2 max-w-lg text-xs leading-relaxed text-slate-400 sm:text-sm">
                  Get answers in both Tamil (தமிழ்) and English together, or switch to
                  Tamil-only, English-only, or Auto-match anytime.
                </p>

                <div className="mt-6 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {[
                    "Explain async/await vs Promises in TypeScript step by step",
                    "வணக்கம் ATLAS! Next.js App Router எப்படி வேலை செய்கிறது என்று தமிழில் சொல்லு",
                    "Calculate compound interest for 50000 at 8.5% over 5 years",
                    "Search the web for the latest Next.js release highlights",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      onClick={() => sendMessage(prompt)}
                      className="atlas-glass rounded-xl p-3 text-left text-xs transition hover:border-amber-400/50 hover:bg-amber-400/10"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {messages.map((msg, msgIndex) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`group max-w-[88%] rounded-2xl px-4 py-3 text-sm sm:max-w-[78%] ${
                    msg.role === "user"
                      ? msg.failed
                        ? "border border-rose-400/60 bg-rose-950/70 text-rose-100 shadow-lg"
                        : "bg-gradient-to-br from-violet-600 via-purple-600 to-rose-600 text-white shadow-lg shadow-purple-950/40"
                      : "atlas-glass shadow-md"
                  }`}
                >
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {msg.attachments.map((att, idx) => (
                        <span
                          key={`${att.name}-${idx}`}
                          className="rounded-lg bg-black/25 px-2.5 py-1 text-[11px] font-medium"
                        >
                          📎 {att.name}
                        </span>
                      ))}
                    </div>
                  )}

                  <div
                    className={`prose prose-sm max-w-none break-words leading-relaxed ${
                      isLight ? "text-slate-800" : "prose-invert"
                    }`}
                  >
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                  </div>

                  {/* Tool Calls & Approval Cards */}
                  {msg.toolCalls && msg.toolCalls.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-amber-400/20 pt-2.5">
                      {msg.toolCalls.map((tc) => (
                        <div
                          key={tc.id}
                          className="rounded-xl border border-slate-700/70 bg-slate-950/60 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-amber-300">{tc.title}</span>
                            <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] uppercase text-slate-300">
                              {tc.status}
                            </span>
                          </div>
                          {tc.summary && (
                            <p className="mt-1 text-slate-300">{tc.summary}</p>
                          )}

                          {tc.toolName === "open_website" &&
                            typeof (tc.output as { openUrl?: string } | undefined)?.openUrl ===
                              "string" && (
                              <a
                                href={(tc.output as { openUrl: string }).openUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-violet-500"
                              >
                                <ExternalLink className="h-3 w-3" /> Open Website
                              </a>
                            )}

                          {tc.status === "pending_approval" && (
                            <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2">
                              <ShieldAlert className="h-4 w-4 text-amber-400" />
                              <span className="flex-1 text-[11px] text-amber-200">
                                Approval required before executing browser automation.
                              </span>
                              <button
                                onClick={() => handleApproveBrowserTool(msg.id, tc, true)}
                                className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => handleApproveBrowserTool(msg.id, tc, false)}
                                className="rounded-md bg-slate-700 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-600"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Clickable Verified Citations */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-3 border-t border-amber-400/20 pt-2.5">
                      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                        Web-Verified Sources
                      </p>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {msg.citations.map((cite) => (
                          <a
                            key={cite.url}
                            href={cite.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-start gap-2 rounded-lg border border-slate-700/70 bg-slate-950/60 p-2 text-[11px] transition hover:border-amber-400/50"
                          >
                            <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-amber-300">{cite.title}</p>
                              <p className="truncate text-[10px] text-slate-400">{cite.url}</p>
                            </div>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* User Message Resend / Failed Retry Controls */}
                  {msg.role === "user" && (
                    <div className="mt-1.5 flex items-center justify-end gap-2 text-[10px]">
                      {msg.failed && (
                        <span className="text-rose-200">
                          {msg.errorText || "Failed to send"}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => handleResendUserMessage(msg)}
                        title="Resend message"
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition disabled:opacity-40 ${
                          msg.failed
                            ? "bg-rose-500/30 font-semibold text-white hover:bg-rose-500/50"
                            : "text-white/75 opacity-80 hover:bg-white/15 hover:text-white group-hover:opacity-100"
                        }`}
                      >
                        <RotateCcw className="h-3 w-3" />
                        {msg.failed ? "Retry" : "Resend"}
                      </button>
                    </div>
                  )}

                  {/* Message Meta, Regenerate & Speak Trigger */}
                  {msg.role === "assistant" && (
                    <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span>
                        {msg.provider && msg.provider !== "none"
                          ? `${msg.provider.toUpperCase()} • ${msg.model}`
                          : "System Notice"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => handleRegenerateAssistantMessage(msgIndex)}
                          title="Resend prompt and regenerate reply"
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-amber-400/15 hover:text-amber-300 disabled:opacity-40"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Retry
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            voice.isSpeaking
                              ? voice.stopSpeaking()
                              : voice.speak(
                                  msg.content,
                                  (msg.languageDetected as SupportedLanguage) ||
                                    preferences.language
                                )
                          }
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-amber-400/15 hover:text-amber-300"
                        >
                          <Volume2 className="h-3 w-3" />
                          {voice.isSpeaking ? "Stop" : "Speak"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}

            {sending && (
              <div className="flex justify-start">
                <div className="atlas-glass flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs text-amber-300">
                  <span className="h-2.5 w-2.5 animate-ping rounded-full bg-amber-400" />
                  {forceWebSearch
                    ? "ATLAS is searching the live web and synthesizing sources..."
                    : "ATLAS is analyzing and formulating a response..."}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </main>

        {/* Voice Mode HUD Overlay */}
        <AnimatePresence>
          {voiceModeOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-slate-950/90 p-6 backdrop-blur-xl"
            >
              <button
                onClick={() => {
                  voice.stopListening();
                  voice.stopSpeaking();
                  setVoiceModeOpen(false);
                }}
                className="absolute right-6 top-6 rounded-full border border-slate-700 bg-slate-900 p-2.5 text-slate-300 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>

              <AtlasOrbCanvas state={orbState} audioLevel={voice.audioLevel} size="lg" />

              <div className="mt-6 max-w-xl text-center">
                <p className="text-sm font-medium text-amber-300">
                  {voice.isListening
                    ? "Listening... Speak in Tamil or English"
                    : voice.isSpeaking
                      ? "ATLAS is speaking... Tap microphone to interrupt"
                      : sending
                        ? "Processing your request..."
                        : "Tap the microphone to talk with ATLAS"}
                </p>

                {voice.liveTranscript && (
                  <div className="mt-4 rounded-2xl border border-amber-400/30 bg-slate-900/80 px-5 py-3 text-sm text-slate-100">
                    “{voice.liveTranscript}”
                  </div>
                )}

                {voice.voiceError && (
                  <p className="mt-3 text-xs text-rose-300">{voice.voiceError}</p>
                )}
              </div>

              <div className="mt-8 flex items-center gap-4">
                <button
                  onClick={() =>
                    voice.isListening ? voice.stopListening() : voice.startListening()
                  }
                  className={`flex h-16 w-16 items-center justify-center rounded-full shadow-xl transition ${
                    voice.isListening
                      ? "bg-emerald-500 text-white shadow-emerald-500/40 ring-4 ring-emerald-400/30"
                      : "bg-gradient-to-br from-amber-500 via-orange-500 to-rose-600 text-white shadow-amber-500/30 hover:scale-105"
                  }`}
                  title={voice.isListening ? "Stop Listening" : "Start Listening"}
                >
                  {voice.isListening ? <MicOff className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
                </button>

                {voice.isSpeaking && (
                  <button
                    onClick={voice.stopSpeaking}
                    className="flex h-12 items-center gap-2 rounded-full border border-rose-500/40 bg-rose-500/15 px-4 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" /> Interrupt
                  </button>
                )}

                <button
                  onClick={voice.toggleMute}
                  className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                  title={voice.isMuted ? "Unmute ATLAS" : "Mute ATLAS"}
                >
                  {voice.isMuted ? <VolumeX className="h-5 w-5 text-rose-400" /> : <Volume2 className="h-5 w-5" />}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom Composer */}
        <footer className="atlas-glass border-t border-amber-400/20 px-4 py-3 sm:px-6">
          <div className="mx-auto max-w-4xl space-y-2">
            {(errorBanner || voice.voiceError) && (
              <div className="flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                <span>{errorBanner || voice.voiceError}</span>
                <button
                  onClick={() => {
                    setErrorBanner(null);
                    voice.clearVoiceError();
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {voice.liveTranscript && !voiceModeOpen && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                <span>Live Transcript: {voice.liveTranscript}</span>
              </div>
            )}

            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {attachments.map((att, idx) => (
                  <span
                    key={`${att.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-xs text-amber-300"
                  >
                    📎 {att.name}
                    <button
                      onClick={() =>
                        setAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <form
              onSubmit={handleSendFromUI}
              className={`flex items-center gap-2 rounded-2xl border p-1.5 shadow-inner ${
                isLight
                  ? "border-slate-300 bg-white/90"
                  : "border-amber-400/25 bg-slate-950/60"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.java,.c,.cpp,.html,.css,.sql,.yaml,.yml,.xml"
                onChange={(e) => handleFileUpload(e.target.files)}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                title="Attach PDF, Document, or Code file"
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-amber-300 disabled:opacity-50"
              >
                <Paperclip className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setForceWebSearch((prev) => !prev)}
                title="Toggle Live Web Search"
                className={`rounded-xl p-2 transition ${
                  forceWebSearch
                    ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40"
                    : "text-slate-400 hover:bg-slate-800 hover:text-amber-300"
                }`}
              >
                <Globe className="h-4 w-4" />
              </button>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  uploading
                    ? "Extracting document contents..."
                    : "Ask ATLAS in Tamil (தமிழ்) or English..."
                }
                className={`flex-1 bg-transparent px-2 py-2 text-sm outline-none ${
                  isLight
                    ? "text-slate-900 placeholder:text-slate-400"
                    : "text-slate-100 placeholder:text-slate-500"
                }`}
              />

              <button
                type="button"
                onClick={() =>
                  voice.isListening ? voice.stopListening() : voice.startListening()
                }
                title={voice.isListening ? "Stop Microphone" : "Speak to ATLAS"}
                className={`rounded-xl p-2 transition ${
                  voice.isListening
                    ? "bg-emerald-500 text-white animate-pulse"
                    : "text-slate-400 hover:bg-slate-800 hover:text-emerald-400"
                }`}
              >
                {voice.isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>

              {voice.isSpeaking && (
                <button
                  type="button"
                  onClick={voice.stopSpeaking}
                  title="Stop Speaking (Interrupt)"
                  className="rounded-xl bg-rose-500/20 p-2 text-rose-300 hover:bg-rose-500/30"
                >
                  <Square className="h-4 w-4 fill-current" />
                </button>
              )}

              <button
                type="button"
                onClick={voice.toggleMute}
                title={voice.isMuted ? "Unmute Voice" : "Mute Voice"}
                className="hidden rounded-xl p-2 text-slate-400 hover:bg-slate-800 sm:inline-flex"
              >
                {voice.isMuted ? (
                  <VolumeX className="h-4 w-4 text-rose-400" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setVoiceModeOpen(true)}
                title="Open JARVIS Voice Mode"
                className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-2 text-amber-300 hover:bg-amber-400/20"
              >
                <AudioWaveform className="h-4 w-4" />
              </button>

              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 text-white shadow hover:brightness-110 disabled:opacity-40"
                title="Send Message"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </footer>
      </div>

      {/* Modals */}
      <ToolsPanel
        open={toolsOpen}
        conversationId={activeConversationId}
        onClose={() => setToolsOpen(false)}
        onToolExecuted={(record) => {
          if (record.toolName === "web_search") {
            loadSearchHistory();
          }
        }}
      />

      <SettingsModal
        open={settingsOpen}
        preferences={preferences}
        capabilities={capabilities}
        micPermission={voice.micPermission}
        onRefreshMic={voice.refreshMicPermission}
        onTestVoice={() =>
          voice.speak(
            "Hello! I am ATLAS, your personal JARVIS-inspired AI assistant.",
            preferences.language
          )
        }
        onClose={() => setSettingsOpen(false)}
        onSavePreferences={handleSavePreferences}
        onClearChats={async () => {
          await fetch("/api/conversations", { method: "DELETE" });
          deleteLocalConversationData();
          setConversations([]);
          handleNewChat();
        }}
        onClearSearchHistory={async () => {
          await fetch("/api/search", { method: "DELETE" });
          setSearchHistory([]);
        }}
      />
    </div>
  );
}
