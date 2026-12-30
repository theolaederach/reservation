import type { Metadata } from "next";
import type { RowDataPacket } from "mysql2/promise";
import { connection } from "next/server";
import { createReservation } from "@/app/admin/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Checkbox, Field, INPUT_STYLE } from "@/components/admin/fields";
import { GroupInputs } from "@/components/admin/group-inputs";
import { requireAdmin } from "@/lib/admin-session";
import { farmToday } from "@/lib/booking/time";
import { listCountedBands } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { formatDuration } from "@/lib/format";

export const instant = false;
export const metadata: Metadata = { title: "Nouvelle réservation", robots: { index: false } };

/**
 * Form for a booking taken by phone or on site.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function NewReservationPage() {
  await connection();
  await requireAdmin();
  const [activities] = await getPool().query<RowDataPacket[]>("SELECT id, title FROM activities ORDER BY position, id");
  // Durations with a rate come from the database, the others allow special events
  const [rates] = await getPool().query<RowDataPacket[]>("SELECT DISTINCT duration_minutes AS minutes FROM rates");
  const durations: number[] = [...new Set([...rates.map((rate) => rate.minutes), 60, 90, 120, 180, 240, 300, 360, 480])].sort((a, b) => a - b);

  return (
    <AdminPage title="Nouvelle réservation">
      <Card>
        <AdminForm action={createReservation} submitLabel="Créer la réservation">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-sm font-bold">
              Activité
              <select name="activity" className={`${INPUT_STYLE} font-normal`}>
                {activities.map((activity) => <option key={activity.id} value={activity.id}>{activity.title}</option>)}
              </select>
            </label>
            <Field label="Date" name="date" type="date" min={farmToday(new Date())} required />
            <Field label="Heure de début" name="start" type="time" />
            <label className="block text-sm font-bold">
              Durée
              <select name="duration" defaultValue={60} className={`${INPUT_STYLE} font-normal`}>
                {durations.map((minutes) => <option key={minutes} value={minutes}>{formatDuration(minutes)}</option>)}
              </select>
            </label>
          </div>
          <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <legend className="mb-2 font-bold">Groupe</legend>
            {(await listCountedBands(getPool())).map((band) => (
              <Field key={band.code} label={band.label} name={band.code} type="number" min={0} max={999} defaultValue={0} required />
            ))}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Prénom et nom" name="name" required maxLength={120} />
            <Field label="Téléphone" name="phone" type="tel" required maxLength={30} />
            <Field label="Courriel (facultatif)" name="email" type="email" maxLength={254} />
          </div>
          <label className="block text-sm font-bold">
            Remarque (facultatif), aussi visible par le client
            <textarea name="comment" rows={3} maxLength={1000} className={`${INPUT_STYLE} font-normal`} />
          </label>
          <details className="rounded-md border border-bark/30 p-4">
            <summary className="cursor-pointer font-bold">École ou garderie : établissement et facture</summary>
            <p className="my-3 text-sm">
              Obligatoire pour l&apos;excursion scolaire et la garderie, ignoré pour les autres activités. Indiquez tous les enfants dans la
              première tranche d&apos;âge et les accompagnants comme adultes. Sauf si la case « Déjà payé » est cochée, une facture est créée.
            </p>
            <GroupInputs />
          </details>
          <div className="max-w-xs">
            <Field label="Prix en CHF (vide : tarif habituel)" name="price" inputMode="decimal" />
          </div>
          <Checkbox name="isPaid">Déjà payé</Checkbox>
          <Checkbox name="allowClose">Accepter moins que la marge habituelle</Checkbox>
          <Checkbox name="allowOverflow">Samedi matin : accepter le dépassement des places ou du nombre de payants par groupe</Checkbox>
          <Checkbox name="ignoresBan">Réserver même si la personne est bannie</Checkbox>
          <p className="text-sm">Pour un samedi matin à la ferme, l&apos;heure et la durée sont toujours 9h30 et 2h : l&apos;heure peut rester vide.</p>
          <p className="text-sm">Les horaires d&apos;ouverture, les âges acceptés et le nombre d&apos;adultes ne sont pas vérifiés. Avec une adresse courriel, le client reçoit une confirmation.</p>
        </AdminForm>
      </Card>
    </AdminPage>
  );
}
