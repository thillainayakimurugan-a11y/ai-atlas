"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthModal } from "@/components/auth/AuthModal";
import type { AuthenticatedUserDTO } from "@/types/atlas";

export default function RegisterPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  const bootstrap = useCallback(async () => {
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.ok) {
        const meData = (await meRes.json()) as { user: AuthenticatedUserDTO | null };
        if (meData.user) {
          router.replace("/");
          return;
        }
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  if (loading) {
    return (
      <div className="atlas-grid-bg flex min-h-screen flex-col items-center justify-center gap-3">
        <div className="h-12 w-12 animate-spin rounded-full border-2 border-amber-400 border-t-fuchsia-500" />
        <p className="text-xs font-medium tracking-[0.25em] text-amber-300">
          LOADING REGISTRATION
        </p>
      </div>
    );
  }

  return (
    <AuthModal
      initialMode="register"
      onAuthenticated={() => router.replace("/")}
    />
  );
}
