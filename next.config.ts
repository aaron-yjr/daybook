import type { NextConfig } from "next";

const API_ORIGIN = process.env.API_ORIGIN ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_ORIGIN}/:path*` }];
  },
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
