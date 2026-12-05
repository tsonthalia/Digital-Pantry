import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["node:sqlite"],
  allowedDevOrigins: ["192.168.4.57", "*.local"],
};

export default nextConfig;
