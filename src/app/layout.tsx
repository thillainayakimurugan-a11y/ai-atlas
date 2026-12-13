import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ATLAS AI — JARVIS Personal Assistant",
  description:
    "Futuristic JARVIS-inspired personal AI assistant with real-time voice conversation, live web search, 3D interactive core, and permission-controlled tools.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body className="antialiased selection:bg-amber-400/30">{children}</body>
    </html>
  );
}
