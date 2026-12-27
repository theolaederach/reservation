"use client";

import { useState, useTransition } from "react";
import { moveOwnReservation } from "@/app/reservation/[publicId]/deplacer/actions";
import { SlotCalendar } from "@/components/slot-calendar";
import { formatDate, formatTime } from "@/lib/format";

/**
 * Calendar to choose the new date of a reservation.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * slug (string): address of the activity.
 * durationMinutes (number): length, which stays the same.
 * today (string): local date as "YYYY-MM-DD".
 *
 * Return :
 * The form (JSX.Element)
 */
export function MoveForm({ publicId, slug, durationMinutes, today }: { publicId: string; slug: string; durationMinutes: number; today: string }) {
  const [slot, setSlot] = useState<{ date: string | null; start: number | null }>({ date: null, start: null });
  const [message, setMessage] = useState<string>("");
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const [isPending, startTransition] = useTransition();
  const { date, start } = slot;

  const submit = (): void => {
    if (date === null || start === null) return;
    startTransition(async () => {
      // A successful move leaves this page, so an answer is always a problem
      setMessage(await moveOwnReservation(publicId, date, start));
      setSlot({ date: null, start: null });
      setRefreshKey((value) => value + 1);
    });
  };

  return (
    <div className="space-y-5">
      <SlotCalendar
        slug={slug}
        durationMinutes={durationMinutes}
        today={today}
        refreshKey={refreshKey}
        movedReservationId={publicId}
        date={date}
        startMinute={start}
        onSelect={(newDate, newStart) => {
          setMessage("");
          setSlot({ date: newDate, start: newStart });
        }}
      />
      {message && <p role="alert" className="appear rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{message}</p>}
      {date !== null && start !== null && <p>Nouvelle date : <strong>{formatDate(date)} à {formatTime(start)}</strong></p>}
      <button type="button" disabled={isPending || date === null || start === null} onClick={submit} className="w-full pressable rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark disabled:opacity-40">
        {isPending ? "Enregistrement…" : "Confirmer la nouvelle date"}
      </button>
    </div>
  );
}
