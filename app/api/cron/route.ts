import type { NextRequest } from "next/server";
import { hashToken, isSameHash } from "@/lib/auth/tokens";
import { forgetVisitors } from "@/lib/auth/visitor";
import { sendReminders } from "@/lib/booking/reminders";
import { deleteExpiredData } from "@/lib/db/cleanup";
import { getPool } from "@/lib/db/pool";
import { getStagesPool, hasStagesConfig } from "@/lib/db/stages-pool";
import { syncFarmCalendar } from "@/lib/farm-calendar/refresh";
import { sendInvoiceReminders } from "@/lib/invoices/reminders";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail/mailer";
import { readDailyLimit, sendNewsletters } from "@/lib/newsletter/send";
import { mollie } from "@/lib/payments/mollie";
import { processPendingPayments } from "@/lib/payments/payments";
import { forgetCandidateVisitors } from "@/lib/stages/applications";

/**
 * Erase the old visitor hashes of the internships. Their database may be down without stopping the other tasks.
 *
 * Return :
 * False when it failed (Promise<boolean>)
 */
async function cleanInternships(): Promise<boolean> {
  if (!hasStagesConfig(process.env)) return true;
  try {
    await forgetCandidateVisitors(getStagesPool());
    return true;
  } catch (error) {
    logger.error("Internship cleanup failed", { error });
    return false;
  }
}

/**
 * Recurring task called by the hosting scheduler.
 *
 * Args :
 * request (NextRequest): query with the secret token.
 *
 * Return :
 * What was done, as JSON (Promise<Response>)
 */
export async function GET(request: NextRequest): Promise<Response> {
  const token: string = request.nextUrl.searchParams.get("token") ?? "";
  const secret: string = process.env.CRON_SECRET ?? "";
  if (secret.length < 32 || !isSameHash(hashToken(token), hashToken(secret))) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  try {
    const payments = await processPendingPayments(getPool(), mollie, sendMail);
    const reminders = await sendReminders(getPool(), sendMail);
    const invoices = await sendInvoiceReminders(getPool(), sendMail);
    await forgetVisitors(getPool());
    const deleted = await deleteExpiredData(getPool());
    const calendar = await syncFarmCalendar();
    // Last, because confirmations and reminders matter more
    const newsletters = await sendNewsletters(getPool(), sendMail, readDailyLimit(process.env));
    const isStagesClean: boolean = await cleanInternships();
    const failed: number = (isStagesClean ? 0 : 1) + payments.failed + reminders.failed + invoices.failed + (calendar?.failed ?? 0) + newsletters.failed;
    // An error status makes the scheduler report the problem
    return Response.json({ payments, reminders, invoices, deleted, calendar, newsletters, isStagesClean }, { status: failed > 0 ? 500 : 200 });
  } catch (error) {
    logger.error("Recurring task failed", { error });
    return Response.json({ error: "server_error" }, { status: 500 });
  }
}
