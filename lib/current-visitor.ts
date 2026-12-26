import { headers } from "next/headers";
import { identifyVisitor } from "./auth/visitor";
import { logger } from "./logger";

/**
 * Identify the visitor of the current request, to limit abuse.
 *
 * Return :
 * The keyed hash of their address, or null when it is unknown (Promise<string | null>)
 */
export async function getVisitorHash(): Promise<string | null> {
  const visitorHash: string | null = identifyVisitor((await headers()).get("x-forwarded-for"));
  if (!visitorHash && process.env.NODE_ENV === "production") {
    logger.warn("Visitor address unknown, limits per visitor are not applied");
  }
  return visitorHash;
}
