"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PublicSession } from "@/lib/booking/sessions";
import { addMonths, datesOfMonth, isoWeekday } from "@/lib/booking/time";
import { formatCount, formatDate, formatTime } from "@/lib/format";

type Props = {
  slug: string;
  durationMinutes: number;
  // True to show only the slots that finish when the farm closes
  endsAtClosing?: boolean;
  today: string;
  refreshKey: number;
  movedReservationId?: string;
  date: string | null;
  startMinute: number | null;
  onSelect: (date: string | null, startMinute: number | null) => void;
};

// Longest month layout: 6 weeks of 7 days
const GRID_CELLS = 42;
// Months opened in turn to find the first free day
const SEARCHED_MONTHS = 3;

type LoadedMonth = {
  key: string;
  days: Record<string, number[]> | null;
  // Mornings kept for the activity shared by several families
  sessions: PublicSession[];
};

/**
 * Month calendar with the free start times of the chosen day.
 *
 * Args :
 * props (Props): activity, duration, current choice and change handler.
 *
 * Return :
 * The calendar (JSX.Element)
 */
export function SlotCalendar({ slug, durationMinutes, endsAtClosing = false, today, refreshKey, movedReservationId, date, startMinute, onSelect }: Props) {
  const thisMonth: string = today.slice(0, 7);
  const [month, setMonth] = useState<string>(thisMonth);
  const [loaded, setLoaded] = useState<LoadedMonth | null>(null);
  // True until a month with free days is found, or the customer chooses a month
  const isSearching = useRef<boolean>(true);
  const key: string = `${slug}|${durationMinutes}|${endsAtClosing}|${month}|${refreshKey}`;

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ slug, duration: String(durationMinutes), month });
    if (endsAtClosing) query.set("closing", "1");
    // The slot being moved must not count as occupied
    if (movedReservationId) query.set("reservation", movedReservationId);
    fetch(`/api/availability?${query}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Status ${response.status}`);
        const body: { days: Record<string, number[]>; sessions: PublicSession[] } = await response.json();
        if (isSearching.current && Object.keys(body.days).length === 0) {
          const next: string = addMonths(month, 1);
          const isOver: boolean = next >= addMonths(thisMonth, SEARCHED_MONTHS);
          isSearching.current = !isOver;
          // Nothing found: go back to the current month
          setMonth(isOver ? thisMonth : next);
          return;
        }
        isSearching.current = false;
        setLoaded({ key, days: body.days, sessions: body.sessions });
      })
      .catch(() => {
        // A cancelled request was replaced by a newer one
        if (!controller.signal.aborted) setLoaded({ key, days: null, sessions: [] });
      });
    return () => controller.abort();
  }, [slug, durationMinutes, endsAtClosing, month, thisMonth, movedReservationId, key]);

  // Ignore the answer of a previous choice while the new one loads
  const current: LoadedMonth | null = loaded?.key === key ? loaded : null;
  const days: Record<string, number[]> = current?.days ?? {};
  const sessions: PublicSession[] = current?.sessions ?? [];
  const dates: string[] = datesOfMonth(month);
  // Fill the last weeks, so the page does not jump when the month changes
  const emptyCells: number = GRID_CELLS - (isoWeekday(dates[0]) - 1) - dates.length;
  const starts: number[] = date ? (days[date] ?? []) : [];
  const monthLabel: string = new Intl.DateTimeFormat("fr-CH", { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );

  let status: string = "";
  if (!current) status = "Chargement des disponibilités…";
  else if (!current.days) status = "Les disponibilités n'ont pas pu être chargées. Rechargez la page.";
  else if (Object.keys(days).length === 0) status = "Aucune disponibilité ce mois-ci. Essayez le mois suivant.";

  const changeMonth = (offset: number): void => {
    isSearching.current = false;
    setMonth(addMonths(month, offset));
    onSelect(null, null);
  };
  const arrowStyle: string = "pressable size-11 rounded-md border border-bark text-xl disabled:opacity-30";

  return (
    <div>
      <div className="flex items-center justify-between">
        <button type="button" className={arrowStyle} aria-label="Mois précédent" disabled={month === thisMonth} onClick={() => changeMonth(-1)}>
          ‹
        </button>
        <p className="text-lg font-bold first-letter:uppercase" aria-live="polite">{monthLabel}</p>
        <button type="button" className={arrowStyle} aria-label="Mois suivant" disabled={month === addMonths(thisMonth, 12)} onClick={() => changeMonth(1)}>
          ›
        </button>
      </div>
      <div
        aria-busy={!current}
        // The delay avoids a flash when the answer is quick
        className="mt-3 grid grid-cols-7 gap-1 text-center transition-opacity aria-busy:opacity-60 aria-busy:delay-150"
      >
        {["Lu", "Ma", "Me", "Je", "Ve", "Sa", "Di"].map((weekday) => (
          <span key={weekday} aria-hidden="true" className="py-1 text-sm font-bold">{weekday}</span>
        ))}
        {dates.map((day, index) => {
          const isOpen: boolean = Boolean(days[day]);
          const isSelected: boolean = day === date;
          let style: string = "text-neutral-500";
          if (isOpen) style = "bg-meadow-light font-bold hover:bg-meadow";
          if (isSelected) style = "bg-bark font-bold text-white";
          if (sessions.some((session) => session.date === day)) style += " ring-2 ring-inset ring-forest";
          return (
            <button
              // Keep the same cells between months, so their colour can fade
              key={index}
              type="button"
              disabled={!isOpen}
              aria-pressed={isSelected}
              aria-label={formatDate(day)}
              // The first day sits under its weekday, the others follow
              style={index === 0 ? { gridColumnStart: isoWeekday(day) } : undefined}
              className={`pressable aspect-square max-h-12 w-full rounded-md ${style}`}
              onClick={() => onSelect(day, null)}
            >
              {index + 1}
            </button>
          );
        })}
        {Array.from({ length: emptyCells }, (_, index) => (
          <span key={`empty-${index}`} aria-hidden="true" className="aspect-square max-h-12 w-full" />
        ))}
      </div>
      <p role="status" className="mt-3 min-h-6 text-sm">{status}</p>
      {sessions.map((session) => (
        <p key={session.date} className="mb-3 rounded-md border-2 border-forest bg-meadow-light p-3 text-sm">
          <strong className="inline-block first-letter:uppercase">{formatDate(session.date)}</strong> : la matinée est réservée à
          l&apos;activité <Link href={`/${session.slug}`} className="font-bold underline">{session.title}</Link>, de 9h30 à 11h30 (
          {session.seatsLeft === 0 ? "complet" : `${formatCount(session.seatsLeft, "place")} encore ${session.seatsLeft > 1 ? "disponibles" : "disponible"}`}).
          {" "}Les autres activités commencent dès 13h30.
        </p>
      ))}
      {date && starts.length > 0 && (
        <fieldset key={date} className="appear mt-2">
          <legend className="font-bold">Heure de début, {formatDate(date)}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {starts.map((start) => (
              <button
                key={start}
                type="button"
                aria-pressed={start === startMinute}
                className={`pressable rounded-md border border-bark px-4 py-2.5 ${start === startMinute ? "bg-bark text-white" : "hover:bg-meadow-light"}`}
                onClick={() => onSelect(date, start)}
              >
                {formatTime(start)}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
