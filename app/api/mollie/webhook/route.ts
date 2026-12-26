import { getPool } from "@/lib/db/pool";
import { refreshCalendarLater } from "@/lib/farm-calendar/refresh";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail/mailer";
import { mollie } from "@/lib/payments/mollie";
import { syncPayment } from "@/lib/payments/payments";

/**
 * Receive a payment change from Mollie.
 *
 * The call only contains an identifier. The status is always read from Mollie,
 * so a forged call cannot confirm a reservation.
 *
 * Args :
 * request (Request): form with the payment identifier.
 *
 * Return :
 * 200 when processed or unknown, 500 to make Mollie try again (Promise<Response>)
 */
export async function POST(request: Request): Promise<Response> {
  const id: string = new URLSearchParams(await request.text()).get("id") ?? "";
  if (!/^tr_\w{1,60}$/.test(id)) return new Response(null, { status: 200 });
  try {
    refreshCalendarLater();
    await syncPayment(getPool(), mollie, id, sendMail);
    return new Response(null, { status: 200 });
  } catch (error) {
    logger.error("Webhook failed", { error, providerId: id });
    return new Response(null, { status: 500 });
  }
}
