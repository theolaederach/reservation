import type { Metadata } from "next";
import { connection } from "next/server";
import { getPool } from "../db/pool";
import { getActivity } from "./activities";
import type { Activity } from "./activities";

/**
 * Title and description of an activity, for browsers and search engines.
 *
 * Args :
 * slug (string): address of the activity.
 *
 * Return :
 * The metadata, empty for an unknown activity (Promise<Metadata>)
 */
export async function getActivityMetadata(slug: string): Promise<Metadata> {
  await connection();
  const activity: Activity | null = await getActivity(getPool(), slug);
  if (!activity) return {};
  // Addresses with a duration point to the main address of the activity
  return { title: activity.title, description: activity.summary, alternates: { canonical: `/${slug}` } };
}
