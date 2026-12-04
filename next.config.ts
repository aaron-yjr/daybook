import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
    agentUpgrade: "security",
  },
  devIndicators: {
    position: "bottom-left",
  },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
