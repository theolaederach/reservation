import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

/**
 * List the network addresses of this computer.
 *
 * Return :
 * The IPv4 addresses (string[])
 */
function listLocalAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .filter((address) => address.family === "IPv4" && !address.internal)
    .map((address) => address.address);
}

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  // Development only: lets a phone on the same network run the pages
  allowedDevOrigins: listLocalAddresses(),
  images: {
    // Photos and logo stay on the farm's main site
    remotePatterns: [new URL("https://www.fermelesbiolles.ch/data/files/**")],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
