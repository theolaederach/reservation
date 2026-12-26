import type { Metadata } from "next";
import { ActivityPage } from "@/components/activity-page";
import { getActivityMetadata } from "@/lib/content/metadata";

export const instant = false;

/**
 * Metadata of the activity.
 *
 * Args :
 * params (Promise): address of the activity.
 *
 * Return :
 * The metadata (Promise<Metadata>)
 */
export async function generateMetadata({ params }: PageProps<"/[slug]">): Promise<Metadata> {
  return getActivityMetadata((await params).slug);
}

/**
 * Activity page, such as /visite.
 *
 * Args :
 * params (Promise): address of the activity.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function Page({ params }: PageProps<"/[slug]">) {
  return <ActivityPage slug={(await params).slug} durationMinutes={null} />;
}
