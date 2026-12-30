import { hostname, networkInterfaces } from "node:os";
import type { NextConfig } from "next";

/**
 * List the names and network addresses of this computer.
 *
 * Return :
 * The host names and IPv4 addresses (string[])
 */
function listLocalHosts(): string[] {
  const addresses: string[] = Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .filter((address) => address.family === "IPv4" && !address.internal)
    .map((address) => address.address);
  // Tailscale gives this computer a short name and a full one, such as name.tailnet.ts.net
  return [hostname(), `${hostname()}.*.ts.net`, ...addresses];
}

// Sent with every answer
const SECURITY_HEADERS: { key: string; value: string }[] = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  // No other site can show these pages in a frame, which protects the buttons of the admin panel
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites never receive the address of a reservation
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The panel scans the tickets with the camera
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: SECURITY_HEADERS }],
  experimental: {
    agentFeedback: true,
    // Photos sent from the admin panel weigh up to 10 MB
    serverActions: { bodySizeLimit: "11mb" },
  },
  // Development only: lets a device on the same network or on Tailscale run the pages
  allowedDevOrigins: listLocalHosts(),
  images: {
    // Photos uploaded in the admin panel
    localPatterns: [{ pathname: "/photos/**", search: "" }],
    // Starting photos and logo stay on the farm's main site
    remotePatterns: [new URL("https://www.fermelesbiolles.ch/data/files/**")],
  },
  // They read their own files or need the same PDF library, which bundling would break
  serverExternalPackages: ["pdfkit", "swissqrbill"],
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
