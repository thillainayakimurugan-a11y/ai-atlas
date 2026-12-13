"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AtlasWorkspace } from "@/components/chat/AtlasWorkspace";
import type { AuthenticatedUserDTO, SystemCapabilities } from "@/types/atlas";

export default function HomePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<AuthenticatedUserDTO | null>(null);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);

  const bootstrap = useCallback(async () => {
    try {
      const [healthRes, meRes] = await Promise.all([
        fetch("/api/health"),
        fetch("/api/auth/me"),
      ]);

      if (healthRes.ok) {
        const healthData = (await healthRes.json()) as {
          capabilities: SystemCapabilities;
        };
        setCapabilities(healthData.capabilities);
      }

      if (meRes.ok) {
        const meData = (await meRes.json()) as { user: AuthenticatedUserDTO | null };
        if (!meData.user) {
          router.replace("/login");
          return;
        }
        setUser(meData.user);
      } else {
        router.replace("/login");
        return;
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  if (loading || !user) {
    return (
      <div className="atlas-grid-bg flex min-h-screen flex-col items-center justify-center gap-3">
        <div className="h-12 w-12 animate-spin rounded-full border-2 border-amber-400 border-t-fuchsia-500" />
        <p className="text-xs font-medium tracking-[0.25em] text-amber-300">
          INITIALIZING ATLAS CORE
        </p>
      </div>
    );
  }

  return (
    <AtlasWorkspace
      user={user}
      capabilities={capabilities}
      onUserUpdate={(nextUser) => setUser(nextUser)}
      onLoggedOut={() => {
        setUser(null);
        router.replace("/login");
      }}
    />
  );
}
