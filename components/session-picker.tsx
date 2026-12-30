"use client";

import { useEffect, useState } from "react";
import type { PublicSession } from "@/lib/booking/sessions";
import { formatDate } from "@/lib/format";

type Props = {
  // Seats needed by the group, babies left out
  people: number;
  refreshKey: number;
  movedReservationId?: string;
  date: string | null;
  onSelect: (date: string) => void;
};

/**
 * Tell how many seats a session has left for a group.
 *
 * Args :
 * seatsLeft (number): free seats.
 * people (number): seats needed.
 *
 * Return :
 * The text in French (string)
 */
function describeSeats(seatsLeft: number, people: number): string {
  if (seatsLeft === 0) return "Complet";
  const seats: string = seatsLeft === 1 ? "1 place disponible" : `${seatsLeft} places disponibles`;
  return seatsLeft < people ? `${seats}, pas assez pour votre groupe` : seats;
}

/**
 * List of the coming Saturdays with their free seats.
 *
 * Args :
 * props (Props): size of the group, current choice and change handler.
 *
 * Return :
 * The list (JSX.Element)
 */
export function SessionPicker({ people, refreshKey, movedReservationId, date, onSelect }: Props) {
  const [sessions, setSessions] = useState<PublicSession[] | null>(null);
  const [hasFailed, setHasFailed] = useState<boolean>(false);

  useEffect(() => {
    const controller = new AbortController();
    const query: string = movedReservationId ? `?${new URLSearchParams({ reservation: movedReservationId })}` : "";
    fetch(`/api/sessions${query}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Status ${response.status}`);
        const body: { sessions: PublicSession[] } = await response.json();
        setSessions(body.sessions);
        setHasFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHasFailed(true);
      });
    return () => controller.abort();
  }, [movedReservationId, refreshKey]);

  if (hasFailed) return <p role="alert">Les dates n&apos;ont pas pu être chargées. Rechargez la page.</p>;
  if (!sessions) return <p role="status">Chargement des dates…</p>;
  if (sessions.length === 0) return <p role="status">Aucune date n&apos;est prévue pour le moment.</p>;
  return (
    <ul className="space-y-2">
      {sessions.map((session) => {
        const isFull: boolean = session.seatsLeft < Math.max(1, people);
        return (
          <li key={session.date}>
            <label className={`flex items-center gap-3 rounded-md border px-4 py-3 ${isFull ? "border-bark/30 text-neutral-600" : "pressable cursor-pointer border-bark has-checked:bg-bark has-checked:text-white"}`}>
              <input type="radio" name="session" className="accent-meadow" disabled={isFull} checked={session.date === date} onChange={() => onSelect(session.date)} />
              <span className="min-w-0 flex-1">
                <strong className="block first-letter:uppercase">{formatDate(session.date)}</strong>
                {session.note && <span className="block break-words text-sm">{session.note}</span>}
              </span>
              <span className="max-w-24 text-right sm:max-w-36 text-sm">{describeSeats(session.seatsLeft, people)}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
