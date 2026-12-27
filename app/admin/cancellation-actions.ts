"use server";

import { cancelPeriod, listAffected, readCancelledPeriod } from "@/lib/admin/cancellation";
import type { CancelledPeriod } from "@/lib/admin/cancellation";
import { readText } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { runAction } from "@/lib/admin/run-action";
import { isPublicId } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { refreshCalendarLater } from "@/lib/farm-calendar/refresh";
import { formatCount } from "@/lib/format";

/**
 * Block a period and cancel the ticked reservations. No email leaves from the site.
 *
 * Args :
 * form (FormData): period, reason and ticked reservations.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function cancelWholePeriod(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const period: CancelledPeriod = readCancelledPeriod(form);
    const publicIds: string[] = form.getAll("reservation").filter((id) => typeof id === "string").filter(isPublicId);
    const count: number = await cancelPeriod(getPool(), period, publicIds, readText(form, "reason").slice(0, 120));
    refreshCalendarLater();
    const isPaying: boolean = (await listAffected(getPool(), period)).some(({ status }) => status === "awaiting_payment");
    return [
      "La plage est bloquée.",
      count > 0 ? `${formatCount(count, "réservation")} à replacer. Prévenez maintenant les clients avec le mail ci-dessous.` : "",
      isPaying ? "Attention : un paiement est encore en cours, rechargez la page dans quelques minutes." : "",
    ].filter(Boolean).join(" ");
  });
}
