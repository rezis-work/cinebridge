import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Never proxy/rehost third-party provider artwork or private signed URLs through Next.js
  images: {
    unoptimized: true,
  },
  transpilePackages: ["@cinebridge/contracts"],
};

export default nextConfig;
