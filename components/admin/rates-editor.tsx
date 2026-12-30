"use client";

import { useState } from "react";
import { Field, INPUT_STYLE } from "@/components/admin/fields";
import type { Rate } from "@/lib/booking/pricing";
import { formatDuration } from "@/lib/format";

type Line = { key: number; rate: Rate | null };

/**
 * Editor of prices and durations, one block per rate. The surrounding form sends the fields.
 *
 * Args :
 * rates (Rate[]): current rates.
 * isPackage (boolean): true when included people and supplements are used.
 * maxDuration (number): longest duration offered, in minutes.
 *
 * Return :
 * The editor (JSX.Element)
 */
export function RatesEditor({ rates, isPackage, maxDuration }: { rates: Rate[]; isPackage: boolean; maxDuration: number }) {
  const [lines, setLines] = useState<Line[]>(rates.map((rate, key) => ({ key, rate })));
  const [nextKey, setNextKey] = useState<number>(rates.length);
  const [hasSupplements, setHasSupplements] = useState<boolean>(isPackage);
  // Keep existing durations that are not a multiple of 15 minutes
  const durations: number[] = [
    ...new Set([...Array.from({ length: maxDuration / 15 }, (_, index) => (index + 1) * 15), ...rates.map((rate) => rate.durationMinutes)]),
  ].sort((a, b) => a - b);
  const francs = (cents: number | undefined): string | undefined => (cents === undefined ? undefined : String(cents / 100));

  const addLine = (): void => {
    setLines([...lines, { key: nextKey, rate: null }]);
    setNextKey(nextKey + 1);
  };

  return (
    <div className="space-y-4">
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="isPackage" checked={hasSupplements} onChange={(event) => setHasSupplements(event.target.checked)} className="mt-0.5 size-4 accent-bark" />
        <span>Forfait : le prix comprend un nombre d&apos;enfants et d&apos;adultes, les personnes en plus paient un supplément</span>
      </label>
      {lines.length === 0 && <p>Aucun tarif.</p>}
      {lines.map(({ key, rate }, index) => (
        <fieldset key={key} className="rounded-md border border-bark/30 p-4">
          <legend className="px-1 font-bold">Tarif {index + 1}</legend>
          <input type="hidden" name="rateKey" value={key} />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Field label="De (personnes)" name="minPeople" type="number" min={1} max={999} defaultValue={rate?.minPeople} required />
            <Field label="À (personnes)" name="maxPeople" type="number" min={1} max={999} defaultValue={rate?.maxPeople} required />
            <label className="block text-sm font-bold">
              Durée
              <select name="duration" defaultValue={rate?.durationMinutes ?? 60} className={`${INPUT_STYLE} font-normal`}>
                {durations.map((minutes) => <option key={minutes} value={minutes}>{formatDuration(minutes)}</option>)}
              </select>
            </label>
            <Field label="Prix (CHF)" name="price" inputMode="decimal" defaultValue={francs(rate?.baseCents)} required />
            {hasSupplements && (
              <>
                <Field label="Enfants compris" name="includedChildren" type="number" min={0} max={999} defaultValue={rate?.includedChildren ?? 0} required />
                <Field label="Adultes compris" name="includedAdults" type="number" min={0} max={999} defaultValue={rate?.includedAdults ?? 0} required />
                <Field label="Par enfant en plus (CHF)" name="extraChild" inputMode="decimal" defaultValue={francs(rate?.extraChildCents ?? 0)} required />
                <Field label="Par adulte en plus (CHF)" name="extraAdult" inputMode="decimal" defaultValue={francs(rate?.extraAdultCents ?? 0)} required />
                <Field label="Enfants au maximum (facultatif)" name="maxChildren" type="number" min={0} max={999} defaultValue={rate?.maxChildren ?? undefined} />
              </>
            )}
            <Field label="Choix du programme au maximum (facultatif)" name="maxOptions" type="number" min={1} max={99} defaultValue={rate?.maxOptions} />
            <div className="col-span-2">
              <Field label="Remarque pour ce groupe (facultatif)" name="notice" maxLength={200} defaultValue={rate?.notice ?? undefined} />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="isDefault" value={key} defaultChecked={rate?.isDefault} className="mt-0.5 size-4 accent-bark" />
              <span>Durée proposée d&apos;office à ce groupe</span>
            </label>
            <button type="button" aria-label={`Retirer le tarif ${index + 1}`} onClick={() => setLines(lines.filter((line) => line.key !== key))} className="pressable rounded-md border border-bark px-4 py-2 text-sm text-bark hover:bg-bark hover:text-white">
              Retirer
            </button>
          </div>
        </fieldset>
      ))}
      <button type="button" onClick={addLine} className="pressable rounded-md border border-bark px-4 py-2 text-sm text-bark hover:bg-bark hover:text-white">
        Ajouter un tarif
      </button>
      <p className="text-sm">Les ajouts et les retraits comptent seulement après « Enregistrer les tarifs ».</p>
    </div>
  );
}
