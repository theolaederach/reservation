import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { appUrl } from "@/lib/app-url";

/**
 * Rules for search engines. Private pages also ask not to be indexed.
 *
 * Return :
 * The content of robots.txt (Promise<MetadataRoute.Robots>)
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  // The public address comes from the server, not from the build
  await connection();
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/"] }, sitemap: appUrl("/sitemap.xml") };
}
