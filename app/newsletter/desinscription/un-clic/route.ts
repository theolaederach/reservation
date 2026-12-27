import type { NextRequest } from "next/server";
import { appUrl } from "@/lib/app-url";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";
import { readUnsubscribeLink, setSubscription } from "@/lib/newsletter/subscription";

/**
 * Unsubscribe from the button of a mail app (RFC 8058).
 *
 * Args :
 * request (NextRequest): signed parameters of the link.
 *
 * Return :
 * An empty answer (Promise<Response>)
 */
export async function POST(request: NextRequest): Promise<Response> {
  const { searchParams } = request.nextUrl;
  try {
    const userId: number | null = readUnsubscribeLink(searchParams.get("u"), searchParams.get("s"));
    if (userId === null) return new Response(null, { status: 400 });
    await setSubscription(getPool(), userId, false);
    return new Response(null, { status: 200 });
  } catch (error) {
    logger.error("One-click unsubscribe failed", { error });
    return new Response(null, { status: 500 });
  }
}

/**
 * Show the confirmation page to mail apps that open the link in a browser.
 *
 * Args :
 * request (NextRequest): signed parameters of the link.
 *
 * Return :
 * The redirection (Response)
 */
export function GET(request: NextRequest): Response {
  return Response.redirect(appUrl(`/newsletter/desinscription${request.nextUrl.search}`));
}
