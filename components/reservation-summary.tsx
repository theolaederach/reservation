import { describeGroupParty, isInvoiced } from "@/lib/booking/groups";
import { GIFTS } from "@/lib/booking/programmes";
import { getDueCents } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { describeSupport } from "@/lib/school/rates";
import type { AgeBand } from "@/lib/content/activities";
import { formatDate, formatPrice, formatTime } from "@/lib/format";

/**
 * Facts of a reservation: activity, slot, group and price.
 *
 * Args :
 * reservation (Reservation): reservation to show.
 * ageBands (AgeBand[]): labels of the age bands.
 *
 * Return :
 * The list (JSX.Element)
 */
export function ReservationSummary({ reservation, ageBands }: { reservation: Reservation; ageBands: AgeBand[] }) {
  const group: string = ageBands
    .filter((band) => reservation.party[band.code] > 0)
    .map((band) => `${band.label} : ${reservation.party[band.code]}`)
    .join(", ");
  const rows: [string, string][] = [
    ["Activité", reservation.title],
    ["Date", formatDate(reservation.date)],
    ["Heure", `${formatTime(reservation.startMinute)} à ${formatTime(reservation.endMinute)}`],
    ["Groupe", isInvoiced(reservation.audience) ? describeGroupParty(reservation.party, reservation.audience) : group],
  ];
  if (reservation.group) {
    const { organisation, street, postalCode, city, grades } = reservation.group;
    rows.push(["Établissement", `${organisation}, ${street}, ${postalCode} ${city}`]);
    if (grades) rows.push(["Degrés", grades]);
  }
  if (reservation.options.length > 0) rows.push(["Programme", reservation.options.join(", ")]);
  if (reservation.gift) rows.push(["Cadeau", GIFTS[reservation.gift]]);
  const { voucher } = reservation;
  if (voucher) {
    rows.push(
      ["Prix", formatPrice(reservation.priceCents)], ["Bon", `${voucher.code} : - ${formatPrice(voucher.coveredCents)}`],
      ["En plus du bon", formatPrice(getDueCents(reservation))],
    );
  } else {
    rows.push(["Total", formatPrice(reservation.priceCents)]);
  }
  const support: [string, string] | null = describeSupport(reservation.support);
  if (support) rows.push(support);

  return (
    <dl className="divide-y divide-bark/20">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-1 py-3 sm:grid-cols-[8rem_1fr]">
          <dt className="font-bold">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
