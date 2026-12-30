import { INPUT_STYLE } from "@/components/form-field";
import { getChildNoun, getRequiredAdults } from "@/lib/booking/groups";
import type { Audience } from "@/lib/booking/groups";
import type { Party } from "@/lib/booking/pricing";
import { formatCount } from "@/lib/format";

const MAX_ADULTS = 60;

/**
 * Two numbers to type for a school or a childcare group: children and adults.
 *
 * Args :
 * audience (Audience): audience of the activity.
 * childrenPerAdult (number | null): most children per adult, null when one adult is enough.
 * party (Party): current group.
 * onChange (function): receives the new group.
 *
 * Return :
 * The fields (JSX.Element)
 */
export function GroupPicker({ audience, childrenPerAdult, party, onChange }: {
  audience: Audience; childrenPerAdult: number | null; party: Party; onChange: (party: Party) => void;
}) {
  const required: number = getRequiredAdults(party.children, childrenPerAdult);
  const isShort: boolean = party.children > 0 && party.adults < required;
  const noun: string = getChildNoun(audience);
  const input = (code: "children" | "adults", label: string, max: number) => (
    <label className="block font-bold">
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        placeholder="0"
        value={party[code] || ""}
        aria-describedby={code === "adults" ? "adults-help" : undefined}
        onChange={(event) => onChange({ ...party, [code]: Math.min(max, Math.max(0, Math.trunc(Number(event.target.value)) || 0)) })}
        className={`${INPUT_STYLE} font-normal`}
      />
    </label>
  );
  return (
    <>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {input("children", `Nombre d'${noun}s`, 999)}
        {input("adults", "Nombre d'accompagnants", MAX_ADULTS)}
      </div>
      <p id="adults-help" className={`mt-3 text-sm ${isShort ? "font-bold text-red-900" : ""}`}>
        {isShort
          ? `Il faut au moins ${formatCount(required, "accompagnant")} pour ${formatCount(party.children, noun)}.`
          : `Les accompagnants participent gratuitement${childrenPerAdult ? `, au moins 1 pour ${childrenPerAdult} ${noun}s` : ""}. Le nombre d'${noun}s peut encore être corrigé auprès de la ferme.`}
      </p>
    </>
  );
}
