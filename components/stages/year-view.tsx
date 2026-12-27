import { addMonths, datesOfMonth } from "@/lib/booking/time";
import { formatShortDate } from "@/lib/format";
import type { Period } from "@/lib/stages/periods";

/**
 * Next 12 months, one line per month and one cell per day.
 *
 * Args :
 * today (string): current date at the farm.
 * periods (Period[]): internships and blocked periods.
 *
 * Return :
 * The view, hidden from screen readers because the page also lists the periods (JSX.Element)
 */
export function YearView({ today, periods }: { today: string; periods: Period[] }) {
  const months: string[] = Array.from({ length: 12 }, (_, index) => addMonths(today.slice(0, 7), index));
  const monthName = new Intl.DateTimeFormat("fr-CH", { timeZone: "UTC", month: "short", year: "2-digit" });
  return (
    <div aria-hidden className="space-y-1.5">
      {months.map((month) => (
        <div key={month} className="grid grid-cols-[4rem_1fr] items-center gap-2 text-sm">
          <span>{monthName.format(new Date(`${month}-01T00:00:00Z`))}</span>
          <div className="grid grid-cols-[repeat(31,minmax(0,1fr))] gap-px">
            {datesOfMonth(month).map((date) => {
              const found: Period[] = periods.filter((period) => period.start <= date && period.end >= date);
              const title: string = [formatShortDate(date), ...found.map(({ label }) => label)].join(" - ");
              // Two colours show an overlap
              const background: string | undefined = found.length > 1
                ? `linear-gradient(${found[0].color} 50%, ${found[1].color} 50%)`
                : found[0]?.color;
              return (
                <span key={date} title={title} style={{ background }} className={`h-6 ${found.length === 0 ? "bg-bark/10" : ""} ${date === today ? "outline-2 outline-black" : ""}`} />
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
