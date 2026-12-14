"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { AtlasOrbCanvas } from "@/components/orb/AtlasOrbCanvas";
import type { AuthenticatedUserDTO } from "@/types/atlas";

interface AuthModalProps {
  initialMode?: "login" | "register";
  onAuthenticated: (user: AuthenticatedUserDTO) => void;
}

export function AuthModal({ initialMode = "login", onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = mode === "login" ? { email, password } : { name, email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const rawText = await res.text();
      let data: { user?: AuthenticatedUserDTO; error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as { user?: AuthenticatedUserDTO; error?: string }) : {};
      } catch {
        data = {};
      }

      if (!res.ok || !data.user) {
        setError(
          data.error ||
            `Authentication failed (HTTP ${res.status}). Please try again.`
        );
        return;
      }

      onAuthenticated(data.user);
    } catch {
      setError("Network error while contacting ATLAS authentication service.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="atlas-grid-bg relative flex min-h-screen items-center justify-center p-4 sm:p-8">
      <div className="grid w-full max-w-5xl grid-cols-1 gap-8 lg:grid-cols-2 lg:items-center">
        {/* Left: JARVIS Hero & Live 3D Core */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center text-center lg:items-start lg:text-left"
        >
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3.5 py-1 text-xs font-medium tracking-wider text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            ATLAS AI CORE // SECURE ACCESS
          </div>
          <h1 className="bg-gradient-to-r from-amber-200 via-rose-300 to-fuchsia-400 bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-5xl">
            Meet ATLAS
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300 sm:text-base">
            Sign in or create an account to access bilingual Tamil &amp; English AI
            conversations, voice interaction, and smart assistant tools.
          </p>

          <div className="mt-6 flex w-full justify-center lg:justify-start">
            <AtlasOrbCanvas state={loading ? "thinking" : "idle"} size="lg" />
          </div>

          <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs text-slate-300 lg:justify-start">
            <span className="rounded-full border border-amber-400/25 bg-[#100a1f]/80 px-3 py-1">
              Tamil + English AI
            </span>
            <span className="rounded-full border border-amber-400/25 bg-[#100a1f]/80 px-3 py-1">
              Real-Time Voice
            </span>
            <span className="rounded-full border border-amber-400/25 bg-[#100a1f]/80 px-3 py-1">
              Encrypted JWT Sessions
            </span>
          </div>
        </motion.div>

        {/* Right: Login / Registration Card */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="atlas-glass-strong rounded-3xl p-6 shadow-2xl shadow-purple-950/40 sm:p-8"
        >
          <div className="mb-6 flex rounded-xl border border-amber-400/20 bg-[#080512]/80 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-medium transition ${
                mode === "login"
                  ? "bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-medium transition ${
                mode === "register"
                  ? "bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Full Name
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-400/80" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-xl border border-amber-400/20 bg-[#080512]/80 py-2.5 pl-10 pr-4 text-sm text-slate-100 outline-none transition focus:border-amber-400"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-400/80" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-amber-400/20 bg-[#080512]/80 py-2.5 pl-10 pr-4 text-sm text-slate-100 outline-none transition focus:border-amber-400"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-400/80" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={mode === "register" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "Minimum 8 characters" : "Enter password"}
                  className="w-full rounded-xl border border-amber-400/20 bg-[#080512]/80 py-2.5 pl-10 pr-10 text-sm text-slate-100 outline-none transition focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-300"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 py-3 text-sm font-semibold text-white shadow-lg shadow-amber-500/25 transition hover:brightness-110 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {loading
                ? "Authenticating..."
                : mode === "login"
                  ? "Sign In to ATLAS AI"
                  : "Create Account & Launch ATLAS"}
            </button>
          </form>
        </motion.div>
      </div>
    </div>
  );
}
