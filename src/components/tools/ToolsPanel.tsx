"use client";

import React, { useState } from "react";
import {
  Calculator,
  Clock,
  Code2,
  FileText,
  Globe,
  Link2,
  Play,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import type { ToolExecutionRecord } from "@/types/atlas";

interface ToolsPanelProps {
  open: boolean;
  conversationId?: string;
  onClose: () => void;
  onToolExecuted: (record: ToolExecutionRecord) => void;
}

type ToolTab =
  | "web_search"
  | "webpage_extract"
  | "calculator"
  | "datetime"
  | "code_analysis"
  | "text_summarize"
  | "browser_automation";

export function ToolsPanel({
  open,
  conversationId,
  onClose,
  onToolExecuted,
}: ToolsPanelProps) {
  const [activeTab, setActiveTab] = useState<ToolTab>("web_search");
  const [inputA, setInputA] = useState("");
  const [inputB, setInputB] = useState("inspect");
  const [inputC, setInputC] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ToolExecutionRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const runTool = async (approved = false) => {
    setLoading(true);
    setError(null);

    let args: Record<string, unknown> = {};
    if (activeTab === "web_search") args = { query: inputA };
    if (activeTab === "webpage_extract") args = { url: inputA };
    if (activeTab === "calculator") args = { expression: inputA };
    if (activeTab === "datetime") args = { timezone: inputA || "Asia/Kolkata" };
    if (activeTab === "code_analysis") args = { code: inputA, language: inputB || "auto" };
    if (activeTab === "text_summarize") args = { text: inputA };
    if (activeTab === "browser_automation") {
      args = {
        url: inputA,
        action: inputB || "inspect",
        selector: inputC || undefined,
      };
    }

    try {
      const res = await fetch("/api/tools/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId,
          toolName: activeTab,
          args,
          approved,
        }),
      });
      const data = (await res.json()) as { toolCall?: ToolExecutionRecord; error?: string };
      if (!res.ok || !data.toolCall) {
        setError(data.error || "Tool execution failed.");
        return;
      }
      setResult(data.toolCall);
      onToolExecuted(data.toolCall);
    } catch {
      setError("Network error executing tool.");
    } finally {
      setLoading(false);
    }
  };

  const tabs: Array<{ id: ToolTab; label: string; icon: React.ReactNode }> = [
    { id: "web_search", label: "Web Search", icon: <Search className="h-4 w-4" /> },
    { id: "webpage_extract", label: "Extract URL", icon: <Link2 className="h-4 w-4" /> },
    { id: "calculator", label: "Calculator", icon: <Calculator className="h-4 w-4" /> },
    { id: "datetime", label: "Date & Time", icon: <Clock className="h-4 w-4" /> },
    { id: "code_analysis", label: "Code Scan", icon: <Code2 className="h-4 w-4" /> },
    { id: "text_summarize", label: "Summarize", icon: <FileText className="h-4 w-4" /> },
    { id: "browser_automation", label: "Playwright", icon: <Globe className="h-4 w-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="atlas-glass-strong flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-amber-400/20 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-amber-300">
              ATLAS Modular Agent Tools
            </h2>
            <p className="text-xs text-slate-400">
              Permission-controlled utilities with audit logging
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 border-b border-slate-800 px-5 py-3">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                setResult(null);
                setError(null);
                setInputA("");
                setInputB(tab.id === "browser_automation" ? "inspect" : "");
                setInputC("");
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeTab === tab.id
                  ? "bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40"
                  : "bg-slate-900/60 text-slate-400 hover:text-slate-200"
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {(activeTab === "web_search" ||
            activeTab === "webpage_extract" ||
            activeTab === "calculator" ||
            activeTab === "datetime") && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                {activeTab === "web_search"
                  ? "Search Query"
                  : activeTab === "webpage_extract"
                    ? "Public URL (https://...)"
                    : activeTab === "calculator"
                      ? "Math Expression (e.g. sqrt(144) + 18 * 4, 150 cm to inch)"
                      : "IANA Timezone (e.g. Asia/Kolkata, America/New_York, UTC)"}
              </label>
              <input
                type="text"
                value={inputA}
                onChange={(e) => setInputA(e.target.value)}
                placeholder={
                  activeTab === "datetime" ? "Asia/Kolkata" : "Enter value..."
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-2.5 text-sm text-slate-100 outline-none focus:border-amber-400"
              />
            </div>
          )}

          {(activeTab === "code_analysis" || activeTab === "text_summarize") && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                {activeTab === "code_analysis" ? "Code Snippet" : "Text to Analyze & Summarize"}
              </label>
              <textarea
                rows={5}
                value={inputA}
                onChange={(e) => setInputA(e.target.value)}
                placeholder="Paste content here..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 p-3 font-mono text-xs text-slate-100 outline-none focus:border-amber-400"
              />
            </div>
          )}

          {activeTab === "browser_automation" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    Playwright runs sandboxed on public URLs only. Passwords, CAPTCHAs,
                    private networks, and restricted logins are never bypassed.
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Target URL</label>
                  <input
                    type="url"
                    value={inputA}
                    onChange={(e) => setInputA(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-300">Action</label>
                  <select
                    value={inputB}
                    onChange={(e) => setInputB(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-400"
                  >
                    <option value="inspect">Inspect Page Content</option>
                    <option value="extract_links">Extract Hyperlinks</option>
                    <option value="screenshot">Capture Viewport Screenshot</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              onClick={() => runTool(false)}
              disabled={loading || (!inputA.trim() && activeTab !== "datetime")}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 px-4 py-2 text-xs font-semibold text-white shadow hover:brightness-110 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {loading ? "Running..." : "Execute Tool"}
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {result && (
            <div className="space-y-3 rounded-xl border border-slate-700/80 bg-slate-950/80 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-amber-300">{result.title}</span>
                <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] uppercase text-slate-300">
                  {result.status}
                </span>
              </div>
              {result.summary && <p className="text-slate-300">{result.summary}</p>}

              {result.status === "pending_approval" && (
                <button
                  onClick={() => runTool(true)}
                  disabled={loading}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  Approve & Execute Browser Action
                </button>
              )}

              {result.output != null && (
                <pre className="max-h-60 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-slate-300">
                  {JSON.stringify(result.output, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
