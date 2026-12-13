"use client";

import React, { useEffect, useState } from "react";
import {
  Brain,
  CheckCircle2,
  Mic,
  Plus,
  Shield,
  Sliders,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { LANGUAGE_CATALOG } from "@/lib/language";
import type {
  MemoryDTO,
  SupportedLanguage,
  SystemCapabilities,
  ThemeMode,
  ToolPermissionMode,
  UserPreferences,
  VoiceGender,
  VoiceProviderMode,
} from "@/types/atlas";
import type { MicPermissionState } from "@/components/voice/useVoiceEngine";

interface SettingsModalProps {
  open: boolean;
  preferences: UserPreferences;
  capabilities: SystemCapabilities | null;
  micPermission: MicPermissionState;
  onRefreshMic: () => void;
  onTestVoice: () => void;
  onClose: () => void;
  onSavePreferences: (next: UserPreferences) => Promise<void>;
  onClearChats: () => Promise<void>;
  onClearSearchHistory: () => Promise<void>;
}

export function SettingsModal(props: SettingsModalProps) {
  if (!props.open) return null;
  return <SettingsModalContent key={JSON.stringify(props.preferences)} {...props} />;
}

function SettingsModalContent({
  preferences,
  capabilities,
  micPermission,
  onRefreshMic,
  onTestVoice,
  onClose,
  onSavePreferences,
  onClearChats,
  onClearSearchHistory,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [memories, setMemories] = useState<MemoryDTO[]>([]);
  const [newMemory, setNewMemory] = useState("");
  const [newMemoryCategory, setNewMemoryCategory] =
    useState<MemoryDTO["category"]>("fact");
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/memories")
      .then((r) => (r.ok ? r.json() : { memories: [] }))
      .then((d: { memories?: MemoryDTO[] }) => {
        if (active) setMemories(d.memories || []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      await onSavePreferences(draft);
      setStatusMessage("Preferences saved to MongoDB Atlas.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddMemory = async () => {
    if (!newMemory.trim()) return;
    const res = await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: newMemory.trim(), category: newMemoryCategory }),
    });
    if (res.ok) {
      const data = (await res.json()) as { memory: MemoryDTO };
      setMemories((prev) => [data.memory, ...prev]);
      setNewMemory("");
    }
  };

  const handleDeleteMemory = async (id: string) => {
    const res = await fetch(`/api/memories?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setMemories((prev) => prev.filter((m) => m.id !== id));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="atlas-glass-strong flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-amber-400/20 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-semibold">ATLAS System & Personalization</h2>
              <p className="text-xs text-slate-400">
                Voice, language, theme, memory, tool permissions, and diagnostics
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6 text-sm">
          {/* Voice & Language */}
          <section className="space-y-4 rounded-xl border border-slate-800/80 bg-slate-950/50 p-4">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Volume2 className="h-4 w-4" /> Voice & Language Matrix
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">Language</label>
                <select
                  value={draft.language}
                  onChange={(e) =>
                    setDraft({ ...draft, language: e.target.value as SupportedLanguage })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                >
                  {LANGUAGE_CATALOG.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Voice Persona</label>
                <select
                  value={draft.voiceGender}
                  onChange={(e) =>
                    setDraft({ ...draft, voiceGender: e.target.value as VoiceGender })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                >
                  <option value="female">Female Voice</option>
                  <option value="male">Male Voice</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Voice Engine</label>
                <select
                  value={draft.voiceProvider}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      voiceProvider: e.target.value as VoiceProviderMode,
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                >
                  <option value="browser">Browser Speech API (Built-in)</option>
                  <option
                    value="openai_realtime"
                    disabled={!capabilities?.openaiRealtimeReady}
                  >
                    OpenAI Realtime API{" "}
                    {capabilities?.openaiRealtimeReady ? "(Ready)" : "(Needs OPENAI_API_KEY)"}
                  </option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex justify-between text-xs text-slate-400">
                  <span>Speech Speed</span>
                  <span>{draft.voiceSpeed.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  value={draft.voiceSpeed}
                  onChange={(e) =>
                    setDraft({ ...draft, voiceSpeed: parseFloat(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs text-slate-400">
                  <span>Voice Volume</span>
                  <span>{Math.round(draft.voiceVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={draft.voiceVolume}
                  onChange={(e) =>
                    setDraft({ ...draft, voiceVolume: parseFloat(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.autoSpeak}
                  onChange={(e) => setDraft({ ...draft, autoSpeak: e.target.checked })}
                  className="accent-amber-400"
                />
                Automatically speak assistant replies
              </label>

              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-xs text-slate-300">
                  <Mic className="h-3.5 w-3.5 text-emerald-400" />
                  Mic: {micPermission}
                </span>
                <button
                  type="button"
                  onClick={onRefreshMic}
                  className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Check Mic
                </button>
                <button
                  type="button"
                  onClick={onTestVoice}
                  className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-400/20"
                >
                  Test Voice
                </button>
              </div>
            </div>
          </section>

          {/* Theme & Search */}
          <section className="grid grid-cols-1 gap-4 rounded-xl border border-slate-800/80 bg-slate-950/50 p-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-amber-300">
                Interface Theme
              </label>
              <select
                value={draft.theme}
                onChange={(e) =>
                  setDraft({ ...draft, theme: e.target.value as ThemeMode })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
              >
                <option value="dark">JARVIS Dark Holographic</option>
                <option value="light">Clean Daylight HUD</option>
              </select>
            </div>
            <div className="flex flex-col justify-center gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.searchEnabled}
                  onChange={(e) =>
                    setDraft({ ...draft, searchEnabled: e.target.checked })
                  }
                  className="accent-amber-400"
                />
                Allow Live Web Search when answering
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.memoryEnabled}
                  onChange={(e) =>
                    setDraft({ ...draft, memoryEnabled: e.target.checked })
                  }
                  className="accent-amber-400"
                />
                Include Saved Personal Memories in context
              </label>
            </div>
          </section>

          {/* Tool Permissions */}
          <section className="space-y-3 rounded-xl border border-slate-800/80 bg-slate-950/50 p-4">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Shield className="h-4 w-4" /> Tool & Automation Permissions
            </h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {(
                [
                  ["web_search", "Web Search"],
                  ["webpage_extract", "Read Webpages"],
                  ["open_website", "Open Links"],
                  ["document_read", "PDF / Docs"],
                  ["calculator", "Calculator"],
                  ["datetime", "Date & Time"],
                  ["code_analysis", "Code Analysis"],
                  ["text_summarize", "Summarizer"],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={draft.toolPermissions[key]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        toolPermissions: {
                          ...draft.toolPermissions,
                          [key]: e.target.checked,
                        },
                      })
                    }
                    className="accent-amber-400"
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="pt-1">
              <label className="mb-1 block text-xs text-slate-400">
                Playwright Browser Automation Policy
              </label>
              <select
                value={draft.toolPermissions.browser_automation}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    toolPermissions: {
                      ...draft.toolPermissions,
                      browser_automation: e.target.value as ToolPermissionMode,
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 sm:w-80"
              >
                <option value="always_ask">Always Ask Confirmation (Recommended)</option>
                <option value="auto_safe">Auto-allow read-only inspection</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
          </section>

          {/* Saved Memories */}
          <section className="space-y-3 rounded-xl border border-slate-800/80 bg-slate-950/50 p-4">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Brain className="h-4 w-4" /> Personal Memory Vault
            </h3>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={newMemory}
                onChange={(e) => setNewMemory(e.target.value)}
                placeholder="e.g., I prefer TypeScript and concise step-by-step explanations"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 outline-none focus:border-amber-400"
              />
              <select
                value={newMemoryCategory}
                onChange={(e) =>
                  setNewMemoryCategory(e.target.value as MemoryDTO["category"])
                }
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
              >
                <option value="fact">Fact</option>
                <option value="preference">Preference</option>
                <option value="project">Project</option>
                <option value="instruction">Instruction</option>
              </select>
              <button
                type="button"
                onClick={handleAddMemory}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>

            <div className="max-h-36 space-y-1.5 overflow-y-auto">
              {memories.length === 0 ? (
                <p className="text-xs text-slate-500">No saved memories yet.</p>
              ) : (
                memories.map((mem) => (
                  <div
                    key={mem.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="mr-2 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] uppercase text-amber-300">
                        {mem.category}
                      </span>
                      <span className="text-slate-200">{mem.content}</span>
                    </div>
                    <button
                      onClick={() => handleDeleteMemory(mem.id)}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Diagnostics & Data Management */}
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/50 p-4 text-xs">
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-slate-900 px-2.5 py-1 text-slate-300">
                DB: {capabilities?.mongodbConnected ? "Connected" : "Needs Setup"}
              </span>
              <span className="rounded-full bg-slate-900 px-2.5 py-1 text-slate-300">
                AI: {capabilities?.activeAiProvider || "none"}
              </span>
              <span className="rounded-full bg-slate-900 px-2.5 py-1 text-slate-300">
                Search: {capabilities?.webSearchProvider || "none"}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClearSearchHistory}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
              >
                Clear Search History
              </button>
              <button
                type="button"
                onClick={onClearChats}
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-rose-300 hover:bg-rose-500/20"
              >
                Clear All Chats
              </button>
            </div>
          </section>

          {statusMessage && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              {statusMessage}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-800 px-6 py-4">
          <button
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            Close
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 px-5 py-2 text-xs font-semibold text-white shadow hover:brightness-110 disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </div>
    </div>
  );
}
