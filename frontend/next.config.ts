import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Silence workspace root warning (monorepo with yarn.lock at root)
  outputFileTracingRoot: process.cwd(),
  // Allow Monaco Editor to load web workers from CDN
  webpack: (config) => {
    config.resolve.fallback = { fs: false, path: false };
    return config;
  },
};

export default nextConfig;
