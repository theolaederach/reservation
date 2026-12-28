import { PrintButton } from "@/components/print-button";
import { FARM } from "@/lib/farm";
import { formatDate, formatDuration, formatPrice } from "@/lib/format";
import { describeParty } from "@/lib/mail/reservation";
import type { Voucher } from "@/lib/vouchers/lookup";

/**
 * Printable part of a voucher. The price is left out, because it may be a present.
 *
 * Args :
 * voucher (Voucher): paid voucher.
 *
 * Return :
 * The voucher and its print button (JSX.Element)
 */
export function VoucherSheet({ voucher }: { voucher: Voucher }) {
  const { activity, party, durationMinutes, expiresOn } = voucher;
  const rows: [string, string][] = activity && party && durationMinutes !== null
    ? [["Activité", activity.title], ["Durée", formatDuration(durationMinutes)], ["Groupe", describeParty(party)]]
    : [["Réduction", formatPrice(voucher.valueCents)]];
  if (expiresOn) rows.push(["Valable jusqu'au", formatDate(expiresOn)]);

  return (
    <div>
      <p className="font-heading text-xl font-semibold">Bon {FARM.name}</p>
      <p className="my-5 rounded-md border-2 border-dashed border-bark p-4 text-center font-mono text-2xl font-bold tracking-wider">{voucher.code}</p>
      {voucher.recipientMessage && <p className="mb-4 whitespace-pre-line break-words italic">{voucher.recipientMessage}</p>}
      <dl className="divide-y divide-bark/20">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr] print:grid-cols-[9rem_1fr]">
            <dt className="font-bold">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm">Pour réserver, saisissez le code dans la page « Bons » du site. Le bon s&apos;utilise en une seule fois.</p>
      <PrintButton />
    </div>
  );
}
