import { countChildren, describeAdultRule, getMinimumAdults, hasEnoughAdults } from "@/lib/booking/adults";
import type { AdultRule } from "@/lib/booking/adults";
import type { Party } from "@/lib/booking/pricing";
import { formatCount } from "@/lib/format";

/**
 * Adults required by an activity, with a warning while some are missing, then the note of the farm about the group.
 *
 * Args :
 * party (Party): current group.
 * rule (AdultRule): rule of the activity.
 * note (string | null): text written by the farm.
 *
 * Return :
 * The texts (JSX.Element)
 */
export function AdultNotice({ party, rule, note }: { party: Party; rule: AdultRule; note: string | null }) {
  const children: number = countChildren(party);
  const text: string = describeAdultRule(rule);
  return (
    <>
      {text && <p className="mt-3 text-sm">{text}</p>}
      {!hasEnoughAdults(party, rule) && (
        <p role="alert" className="mt-3 text-sm font-bold text-red-900">
          Il faut au moins {formatCount(getMinimumAdults(children, rule), "adulte")} pour {formatCount(children, "enfant")}.
        </p>
      )}
      {note && <p className="mt-3 whitespace-pre-line rounded-md bg-meadow-light p-3 text-sm">{note}</p>}
    </>
  );
}
