import fs from "fs";
import path from "path";
import type { NextConfig } from "next";

const rootEnvPath = path.resolve(process.cwd(), "../../.env");
if (fs.existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}

const nextConfig: NextConfig = {
  transpilePackages: [
    "@aurazone/ui",
    "@aurazone/api-client",
    "@aurazone/utils",
    "@aurazone/validators",
    "@aurazone/config-tailwind",
  ],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.amazonaws.com" },
      { protocol: "https", hostname: "**.aurazone.com" },
      { protocol: "https", hostname: "**.aurazone.shop" },
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
  },
  async rewrites() {
    return [
      {
        source: "/verify-email",
        destination: "/verify",
      },
    ];
  },
};

export default nextConfig;
