import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { appUrl } from "@/lib/app-url";
import { listActivities } from "@/lib/content/activities";
import type { ActivitySummary } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";

const FIXED_PAGES: string[] = ["/", "/bons", "/bons/offrir", "/stages", "/newsletter", "/conditions"];

/**
 * Public pages for search engines, with the activities open to booking.
 *
 * Return :
 * The content of sitemap.xml (Promise<MetadataRoute.Sitemap>)
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const activities: ActivitySummary[] = await listActivities(getPool());
  return [...FIXED_PAGES, ...activities.map(({ slug }) => `/${slug}`)].map((page) => ({ url: appUrl(page) }));
}
