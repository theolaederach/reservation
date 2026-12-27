import { connection } from "next/server";
import { farmToday } from "@/lib/booking/time";
import { getStagesPool } from "@/lib/db/stages-pool";
import { logger } from "@/lib/logger";
import { listPublicPeriods } from "@/lib/stages/periods";

/**
 * Give the periods without internships. No candidate is ever named.
 *
 * Return :
 * The periods, as JSON (Promise<Response>)
 */
export async function GET(): Promise<Response> {
  await connection();
  try {
    return Response.json(await listPublicPeriods(getStagesPool(), farmToday(new Date())), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logger.error("Unavailable periods could not be read", { error });
    return Response.json({ error: "server_error" }, { status: 500 });
  }
}
