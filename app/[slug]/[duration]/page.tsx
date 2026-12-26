import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActivityPage } from "@/components/activity-page";
import { getActivityMetadata } from "@/lib/content/metadata";
import { parseDuration } from "@/lib/format";

export const instant = false;

/**
 * Metadata of the activity.
 *
 * Args :
 * params (Promise): address of the activity and duration.
 *
 * Return :
 * The metadata (Promise<Metadata>)
 */
export async function generateMetadata({ params }: PageProps<"/[slug]/[duration]">): Promise<Metadata> {
  return getActivityMetadata((await params).slug);
}

/**
 * Activity page with a preselected duration, such as /visite/1h30.
 *
 * Args :
 * params (Promise): address of the activity and duration.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function Page({ params }: PageProps<"/[slug]/[duration]">) {
  const { slug, duration } = await params;
  const minutes: number | null = parseDuration(duration);
  if (minutes === null) notFound();
  return <ActivityPage slug={slug} durationMinutes={minutes} />;
}
