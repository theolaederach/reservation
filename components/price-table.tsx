import { getChildNoun, isInvoiced } from "@/lib/booking/groups";
import type { Audience } from "@/lib/booking/groups";
import type { FamilyPrices, Rate } from "@/lib/booking/pricing";
import type { Formula } from "@/lib/booking/programmes";
import { formatCount, formatDuration, formatPrice } from "@/lib/format";

/**
 * Describe who is covered by a rate.
 *
 * Args :
 * rate (Rate): rate to describe.
 *
 * Return :
 * The description in French (string)
 */
function describeGroup(rate: Rate): string {
  if (rate.includedChildren === 0 && rate.includedAdults === 0) {
    if (rate.minPeople === rate.maxPeople) return formatCount(rate.maxPeople, "personne");
    return `${rate.minPeople} à ${rate.maxPeople} personnes`;
  }
  const included: string[] = [];
  if (rate.includedChildren > 0) included.push(formatCount(rate.includedChildren, "enfant"));
  if (rate.includedAdults > 0) included.push(formatCount(rate.includedAdults, "adulte"));
  return `Jusqu'à ${included.join(" et ")}`;
}

/**
 * List the supplements of a rate.
 *
 * Args :
 * rate (Rate): rate to describe.
 *
 * Return :
 * The supplements in French, empty when there are none (string)
 */
function describeSupplements(rate: Rate): string {
  const parts: string[] = [];
  if (rate.extraChildCents > 0) parts.push(`+${formatPrice(rate.extraChildCents)} par enfant supplémentaire`);
  if (rate.extraAdultCents > 0) parts.push(`+${formatPrice(rate.extraAdultCents)} par adulte supplémentaire`);
  if (parts.length > 0) parts.push(`${rate.maxPeople} personnes au maximum`);
  return parts.join(", ");
}

/**
 * List the prices of a family.
 *
 * Args :
 * rate (Rate): rate with a price per family.
 * prices (FamilyPrices): prices from the third child.
 * note (string | null): free text shown under the prices.
 *
 * Return :
 * The table (JSX.Element)
 */
function FamilyPriceTable({ rate, prices, note }: { rate: Rate; prices: FamilyPrices; note: string | null }) {
  const lines: [string, string][] = [
    ["1er et 2e enfant, chacun", formatPrice(rate.extraChildCents)],
    ["3e enfant", formatPrice(prices.thirdChildCents)],
    ["4e enfant et suivants, chacun", formatPrice(prices.nextChildCents)],
  ];
  if (rate.includedAdults > 0) lines.push([`Jusqu'à ${formatCount(rate.includedAdults, "adulte")}, avec un enfant`, "Gratuit"]);
  lines.push([rate.includedAdults > 0 ? "Adulte supplémentaire ou sans enfant" : "Adulte", formatPrice(rate.extraAdultCents)]);
  return (
    <section className="rounded-lg bg-white p-6 shadow-xl sm:p-8">
      <h2 className="text-2xl font-semibold">Tarifs par famille</h2>
      <table className="mt-4 w-full text-left">
        <tbody>
          {lines.map(([label, price]) => (
            <tr key={label} className="border-t border-bark/30">
              <th scope="row" className="py-2 pr-3 font-normal">{label}</th>
              <td className="whitespace-nowrap py-2 text-right align-top font-bold">{price}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-sm">Durée : {formatDuration(rate.durationMinutes)}. {formatCount(rate.maxPeople, "personne")} {rate.maxPeople > 1 ? "payantes" : "payante"} au maximum par groupe.</p>
      {note && <p className="mt-4 text-sm">{note}</p>}
    </section>
  );
}

/**
 * List the prices of a school or a childcare group.
 *
 * Args :
 * rates (Rate[]): rates of the activity.
 * audience (Audience): audience of the activity.
 * note (string | null): free text shown under the prices.
 *
 * Return :
 * The table (JSX.Element)
 */
function GroupPriceTable({ rates, audience, note }: { rates: Rate[]; audience: Audience; note: string | null }) {
  const noun: string = getChildNoun(audience);
  const maxChildren: number = Math.max(...rates.map((rate) => rate.maxChildren ?? rate.maxPeople));
  return (
    <section className="rounded-lg bg-white p-6 shadow-xl sm:p-8">
      <h2 className="text-2xl font-semibold">Tarifs</h2>
      <table className="mt-4 w-full text-left">
        <thead className="border-b-2 border-bark">
          <tr>
            <th scope="col" className="py-2 pr-3">Durée</th>
            <th scope="col" className="py-2 text-right">Prix</th>
          </tr>
        </thead>
        <tbody>
          {[...rates].sort((a, b) => a.durationMinutes - b.durationMinutes || a.minPeople - b.minPeople).map((rate) => {
            // The base price is often the price of a child multiplied by a minimum
            const isPerChild: boolean = rate.extraChildCents > 0 && rate.baseCents === rate.includedChildren * rate.extraChildCents;
            return (
              <tr key={`${rate.durationMinutes}-${rate.minPeople}`} className="border-t border-bark/30">
                <th scope="row" className="py-2 pr-3 align-top font-normal">{formatDuration(rate.durationMinutes)}</th>
                <td className="py-2 text-right">
                  <strong>{isPerChild ? `${formatPrice(rate.extraChildCents)} par ${noun}` : `${formatPrice(rate.baseCents)} jusqu'à ${formatCount(rate.includedChildren, noun)}`}</strong>
                  <span className="block text-sm text-neutral-700">
                    {isPerChild ? `minimum ${formatPrice(rate.baseCents)}` : `+${formatPrice(rate.extraChildCents)} par ${noun} supplémentaire`}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-4 text-sm">
        Accompagnants gratuits. {formatCount(maxChildren, noun)} au maximum en ligne : pour un plus grand groupe, contactez-nous.
        Vous payez après la visite, avec une facture envoyée par courriel.
      </p>
      {note && <p className="mt-4 text-sm">{note}</p>}
    </section>
  );
}

/**
 * Table of every duration and price of an activity.
 *
 * Args :
 * rates (Rate[]): rates of the activity.
 * note (string | null): free text shown under the table.
 * audience (Audience): audience of the activity.
 * formulas (Formula[]): what each duration includes.
 *
 * Return :
 * The table (JSX.Element)
 */
export function PriceTable({ rates, note, audience, formulas }: { rates: Rate[]; note: string | null; audience: Audience; formulas: Formula[] }) {
  if (isInvoiced(audience)) return <GroupPriceTable rates={rates} audience={audience} note={note} />;
  const familyRate: Rate | undefined = rates.find((rate) => rate.family);
  if (familyRate?.family) return <FamilyPriceTable rate={familyRate} prices={familyRate.family} note={note} />;
  const sorted: Rate[] = [...rates].sort(
    (a, b) => a.minPeople - b.minPeople || a.durationMinutes - b.durationMinutes,
  );
  const described: Formula[] = formulas.filter(
    (formula) => formula.info && rates.some((rate) => rate.durationMinutes === formula.durationMinutes),
  );
  return (
    <section className="rounded-lg bg-white p-6 shadow-xl sm:p-8">
      <h2 className="text-2xl font-semibold">Tarifs</h2>
      <table className="mt-4 w-full text-left">
        <thead className="border-b-2 border-bark">
          <tr>
            <th scope="col" className="py-2 pr-3">Groupe</th>
            <th scope="col" className="py-2 pr-3">Durée</th>
            <th scope="col" className="py-2 text-right">Prix</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((rate, index) => {
            const isNewGroup: boolean = rate.minPeople !== sorted[index - 1]?.minPeople;
            const supplements: string = describeSupplements(rate);
            return (
              <tr key={`${rate.minPeople}-${rate.durationMinutes}`} className={isNewGroup ? "border-t border-bark/30" : ""}>
                <td className="py-1.5 pr-3 align-top">
                  {isNewGroup || supplements ? describeGroup(rate) : ""}
                  {supplements && <span className="block text-sm text-neutral-700">{supplements}</span>}
                </td>
                <td className="py-1.5 pr-3 align-top">{formatDuration(rate.durationMinutes)}</td>
                <td className="whitespace-nowrap py-1.5 text-right align-top font-bold">{formatPrice(rate.baseCents)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {described.length > 0 && (
        <dl className="mt-4 space-y-2 text-sm">
          {described.map((formula) => (
            <div key={formula.durationMinutes}>
              <dt className="inline font-bold">{formatDuration(formula.durationMinutes)} :</dt>{" "}
              <dd className="inline">{formula.info}</dd>
            </div>
          ))}
        </dl>
      )}
      {note && <p className="mt-4 text-sm">{note}</p>}
    </section>
  );
}
