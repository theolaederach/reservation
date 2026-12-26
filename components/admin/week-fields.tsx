import { INPUT_STYLE } from "@/components/admin/fields";
import type { Interval } from "@/lib/booking/slots";
import { WEEKDAYS } from "@/lib/content/activities";
import { formatTimeInput } from "@/lib/format";

/**
 * Opening and closing times of each day of the week.
 *
 * Args :
 * week (Interval[][]): current periods of each day, Monday first.
 *
 * Return :
 * The fields (JSX.Element)
 */
export function WeekFields({ week }: { week: Interval[][] }) {
  return (
    <div className="space-y-3">
      <p className="text-sm">Deux plages par jour, par exemple le matin et l&apos;après-midi. Laissez vide un jour ou une plage sans ouverture.</p>
      {week.map((periods, index) => (
        <fieldset key={WEEKDAYS[index]} className="grid items-center gap-x-8 gap-y-2 border-t border-bark/20 pt-3 sm:grid-cols-[6rem_1fr_1fr]">
          <legend className="float-left font-bold sm:contents"><span>{WEEKDAYS[index]}</span></legend>
          {Array.from({ length: Math.max(2, periods.length) }, (_, line) => {
            const period: Interval | undefined = periods[line];
            const label: string = `${WEEKDAYS[index]}, plage ${line + 1}`;
            return (
              <span key={line} className="flex items-center gap-2">
                <input type="time" name={`start${index + 1}`} aria-label={`${label}, début`} defaultValue={period && formatTimeInput(period.start)} className={INPUT_STYLE} />
                à
                <input type="time" name={`end${index + 1}`} aria-label={`${label}, fin`} defaultValue={period && formatTimeInput(period.end)} className={INPUT_STYLE} />
              </span>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}
