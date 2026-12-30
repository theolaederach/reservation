import { FARM } from "@/lib/farm";
import { formatDate, formatDuration, formatPrice } from "@/lib/format";
import { describeParty } from "@/lib/mail/reservation";
import type { Voucher } from "@/lib/vouchers/lookup";

/**
 * Content of a voucher, with a link to the file to print. The price is left out, because it may be a present.
 *
 * Args :
 * voucher (Voucher): paid voucher.
 * pdfPath (string): address of the file to print.
 *
 * Return :
 * The voucher and its link (JSX.Element)
 */
export function VoucherSheet({ voucher, pdfPath }: { voucher: Voucher; pdfPath: string }) {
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
      <a href={pdfPath} target="_blank" className="pressable mt-5 inline-block rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark print:hidden">
        Ouvrir le bon à imprimer (PDF)
      </a>
      <p className="mt-3 text-sm print:hidden">Format A4 paysage. Pour un recto verso, choisissez « Retourner sur les bords courts ».</p>
    </div>
  );
}
