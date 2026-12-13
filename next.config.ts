import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["mongoose", "pdf-parse", "playwright"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
