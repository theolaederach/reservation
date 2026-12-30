"use client";

import { useState, useTransition } from "react";
import { moveOwnReservation } from "@/app/reservation/[publicId]/deplacer/actions";
import { isBlocked, RemainingSteps } from "@/components/remaining-steps";
import type { Step } from "@/components/remaining-steps";
import { SessionPicker } from "@/components/session-picker";
import { SlotCalendar } from "@/components/slot-calendar";
import { SESSION_START } from "@/lib/booking/sessions";
import { formatDate, formatTime } from "@/lib/format";

/**
 * Calendar to choose the new date of a reservation.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * slug (string): address of the activity.
 * durationMinutes (number): length, which stays the same.
 * today (string): local date as "YYYY-MM-DD".
 * sessionPeople (number | null): seats needed for a shared session, null for a usual activity.
 *
 * Return :
 * The form (JSX.Element)
 */
export function MoveForm({ publicId, slug, durationMinutes, today, sessionPeople }: { publicId: string; slug: string; durationMinutes: number; today: string; sessionPeople: number | null }) {
  const [slot, setSlot] = useState<{ date: string | null; start: number | null }>({ date: null, start: null });
  const [message, setMessage] = useState<string>("");
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const [isPending, startTransition] = useTransition();
  const { date, start } = slot;

  const steps: Step[] = [
    { id: "day", done: "Jour choisi", todo: date === null ? `Choisissez un ${sessionPeople === null ? "nouveau jour" : "autre samedi"}.` : null },
    // The time only shows once a day is chosen
    ...(date !== null && sessionPeople === null
      ? [{ id: "time", done: "Heure choisie", todo: start === null ? "Choisissez une heure de début." : null }]
      : []),
  ];

  const submit = (): void => {
    if (date === null || start === null) return;
    startTransition(async () => {
      // A successful move leaves this page, so an answer is always a problem
      setMessage(await moveOwnReservation(publicId, date, start));
      setSlot({ date: null, start: null });
      setRefreshKey((value) => value + 1);
    });
  };

  const select = (newDate: string | null, newStart: number | null): void => {
    setMessage("");
    setSlot({ date: newDate, start: newStart });
  };

  return (
    <div className="space-y-5">
      {sessionPeople === null ? (
        <SlotCalendar
          slug={slug}
          durationMinutes={durationMinutes}
          today={today}
          refreshKey={refreshKey}
          movedReservationId={publicId}
          date={date}
          startMinute={start}
          onSelect={select}
        />
      ) : (
        <SessionPicker
          people={sessionPeople}
          refreshKey={refreshKey}
          movedReservationId={publicId}
          date={date}
          onSelect={(newDate) => select(newDate, SESSION_START)}
        />
      )}
      {message && <p role="alert" className="appear rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{message}</p>}
      {date !== null && start !== null && <p>Nouvelle date : <strong>{formatDate(date)} à {formatTime(start)}</strong></p>}
      <button type="button" disabled={isPending || isBlocked(steps)} aria-describedby="move-steps" onClick={submit} className="w-full pressable rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark disabled:opacity-40">
        {isPending ? "Enregistrement…" : "Confirmer la nouvelle date"}
      </button>
      <RemainingSteps id="move-steps" steps={steps} />
    </div>
  );
}
