import { appUrl } from "../app-url.ts";
import { writeEvent } from "../booking/ics.ts";
import type { Reservation } from "../booking/reservations.ts";
import { FARM } from "../farm.ts";
import { listFacts } from "../mail/reservation.ts";

/**
 * Tell if an event was written by this site.
 *
 * Args :
 * uid (string): identifier of the event.
 *
 * Return :
 * True for a copied reservation or a test event (boolean)
 */
export function isSiteEvent(uid: string): boolean {
  return uid.startsWith("ferme-") && uid.endsWith("@fermelesbiolles.ch");
}

/**
 * Write the event shown in the farm's calendar, with the details of the customer.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 * isTest (boolean): true when the payment was simulated.
 * isDue (boolean): true when the customer pays at the farm.
 * now (Date): instant of writing.
 *
 * Return :
 * The content of the event (string)
 */
export function buildFarmEvent(reservation: Reservation, isTest: boolean, isDue: boolean, now: Date): string {
  const { contact, party } = reservation;
  const people: number = Object.values(party).reduce((total, count) => total + count, 0);
  const facts: string[][] = [
    ["Client", contact?.name ?? ""], ["Téléphone", contact?.phone ?? ""], ["Courriel", contact?.email ?? ""],
    ...listFacts(reservation, isDue ? "À payer sur place" : "Montant payé"),
    ["Panel", appUrl(`/admin/reservations/${reservation.publicId}`)],
  ];
  return writeEvent({
    // Different from the customer's event, so one calendar can contain both
    uid: `ferme-${reservation.publicId}@fermelesbiolles.ch`,
    reservation,
    now,
    texts: {
      title: `${isTest ? "[TEST] " : ""}${reservation.title} - ${reservation.group?.organisation ?? contact?.name ?? "Client"} (${people} pers.)`,
      location: `${FARM.name}, ${FARM.street}, ${FARM.city}`,
      description: facts.filter(([, value]) => value).map(([label, value]) => `${label} : ${value}`).join("\n"),
    },
  });
}
