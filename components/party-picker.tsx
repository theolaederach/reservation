"use client";

import type { Party } from "@/lib/booking/pricing";
import type { AgeBand } from "@/lib/content/activities";

/**
 * Buttons that set the number of people per age band.
 *
 * Args :
 * ageBands (AgeBand[]): age bands accepted by the activity.
 * party (Party): current group.
 * onChange (function): receives the new group.
 *
 * Return :
 * The list (JSX.Element)
 */
export function PartyPicker({ ageBands, party, onChange }: { ageBands: AgeBand[]; party: Party; onChange: (party: Party) => void }) {
  const stepStyle: string = "pressable size-11 rounded-md border border-bark text-xl disabled:opacity-30";
  const change = (code: keyof Party, step: number): void => onChange({ ...party, [code]: Math.max(0, party[code] + step) });
  return (
    <ul className="mt-3 divide-y divide-bark/20">
      {ageBands.map((band) => (
        <li key={band.code} className="flex items-center justify-between gap-4 py-2">
          <span>
            {band.label} <span className="text-sm text-neutral-700">({band.ages})</span>
          </span>
          <span className="flex items-center gap-1">
            <button type="button" className={stepStyle} aria-label={`Retirer : ${band.label}`} disabled={party[band.code] === 0} onClick={() => change(band.code, -1)}>
              −
            </button>
            <output className="w-9 text-center font-bold" aria-label={band.label}>{party[band.code]}</output>
            <button type="button" className={stepStyle} aria-label={`Ajouter : ${band.label}`} disabled={party[band.code] >= 99} onClick={() => change(band.code, 1)}>
              +
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}
