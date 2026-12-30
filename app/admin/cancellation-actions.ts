"use server";

import { cancelPeriod, listAffected, readCancelledPeriod } from "@/lib/admin/cancellation";
import type { AffectedReservation, CancelledPeriod } from "@/lib/admin/cancellation";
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
    const affected: AffectedReservation[] = await listAffected(getPool(), period);
    const isPaying: boolean = affected.some(({ status }) => status === "awaiting_payment");
    const groups: string[] = affected.filter((item) => item.isGroup && item.status === "to_reschedule").map((item) => item.name);
    return [
      "La plage est bloquée.",
      count > 0 ? `${formatCount(count, "réservation")} à replacer. Prévenez maintenant les clients avec le mail ci-dessous.` : "",
      groups.length > 0 ? `Écoles et garderies à appeler, car elles ne choisissent pas leur date en ligne : ${groups.join(", ")}.` : "",
      isPaying ? "Attention : un paiement est encore en cours, rechargez la page dans quelques minutes." : "",
    ].filter(Boolean).join(" ");
  });
}
