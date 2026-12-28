"use client";

import { useState } from "react";
import { Field, INPUT_STYLE } from "@/components/admin/fields";
import type { AgeBand } from "@/lib/content/activities";
import { formatDuration } from "@/lib/format";

/**
 * Fields that say what a new voucher gives: an activity or an amount.
 *
 * Args :
 * activities (object[]): identifier, title and durations of each activity.
 * ageBands (AgeBand[]): age bands that count in a group.
 *
 * Return :
 * The fields (JSX.Element)
 */
export function VoucherFields({ activities, ageBands }: { activities: { id: number; title: string; durations: number[] }[]; ageBands: AgeBand[] }) {
  const [isDiscount, setIsDiscount] = useState<boolean>(false);
  const [activityId, setActivityId] = useState<number>(activities[0]?.id ?? 0);
  const durations: number[] = activities.find((activity) => activity.id === activityId)?.durations ?? [];

  return (
    <>
      <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
        <legend className="mb-2 font-bold">Type de bon</legend>
        <label className="flex items-center gap-2"><input type="radio" name="kind" value="activity" className="accent-bark" checked={!isDiscount} onChange={() => setIsDiscount(false)} />Activité</label>
        <label className="flex items-center gap-2"><input type="radio" name="kind" value="discount" className="accent-bark" checked={isDiscount} onChange={() => setIsDiscount(true)} />Réduction en CHF</label>
      </fieldset>
      {!isDiscount && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-bold">
              Activité
              <select name="activity" value={activityId} onChange={(event) => setActivityId(Number(event.target.value))} className={`${INPUT_STYLE} font-normal`}>
                {activities.map((activity) => <option key={activity.id} value={activity.id}>{activity.title}</option>)}
              </select>
            </label>
            <label className="block text-sm font-bold">
              Durée
              <select key={activityId} name="duration" className={`${INPUT_STYLE} font-normal`}>
                {durations.map((minutes) => <option key={minutes} value={minutes}>{formatDuration(minutes)}</option>)}
              </select>
            </label>
          </div>
          <fieldset className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <legend className="mb-2 font-bold">Groupe</legend>
            {ageBands.map((band) => (
              <Field key={band.code} label={band.label} name={band.code} type="number" min={0} max={999} defaultValue={0} required />
            ))}
          </fieldset>
        </>
      )}
      <div className="max-w-xs">
        <Field key={String(isDiscount)} label={isDiscount ? "Réduction en CHF" : "Prix en CHF (vide : tarif habituel)"} name="price" inputMode="decimal" required={isDiscount} />
      </div>
    </>
  );
}
