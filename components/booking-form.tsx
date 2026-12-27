"use client";

import { useState, useTransition } from "react";
import { bookSlot } from "@/app/reservation/actions";
import { SlotCalendar } from "@/components/slot-calendar";
import { countPeople, getQuotes } from "@/lib/booking/pricing";
import type { Party, Quote, Rate } from "@/lib/booking/pricing";
import type { ActivityOption, AgeBand } from "@/lib/content/activities";
import { FARM } from "@/lib/farm";
import { formatCount, formatDate, formatDuration, formatPrice, formatTime } from "@/lib/format";

type Props = {
  slug: string;
  rates: Rate[];
  options: ActivityOption[];
  ageBands: AgeBand[];
  excludedBands: AgeBand[];
  advisedAge: number | null;
  adultsInfo: string;
  initialDuration: number | null;
  today: string;
};

const EMPTY_PARTY: Party = { babies: 0, children: 0, juniors: 0, teens: 0, adults: 0 };

/**
 * Booking form: group, duration, programme, then day and time.
 *
 * Args :
 * props (Props): activity data prepared by the server.
 *
 * Return :
 * The form (JSX.Element)
 */
export function BookingForm({ slug, rates, options, ageBands, excludedBands, advisedAge, adultsInfo, initialDuration, today }: Props) {
  const [party, setParty] = useState<Party>(EMPTY_PARTY);
  const [wantedDuration, setWantedDuration] = useState<number | null>(initialDuration);
  const [optionIds, setOptionIds] = useState<number[]>([]);
  const [slot, setSlot] = useState<{ date: string | null; start: number | null }>({ date: null, start: null });
  const [message, setMessage] = useState<string>("");
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const [isPending, startTransition] = useTransition();

  const people: number = countPeople(party);
  const quotes: Quote[] = getQuotes(rates, party);
  // Keep the wanted duration when the group allows it, otherwise use the recommended one
  const quote: Quote | undefined =
    quotes.find((item) => item.durationMinutes === wantedDuration) ?? quotes.find((item) => item.isDefault) ?? quotes[0];
  const isReplaced: boolean = quote !== undefined && wantedDuration !== null && quote.durationMinutes !== wantedDuration;
  const notice: string | null = quotes.find((item) => item.notice)?.notice ?? null;
  const packageRate: Rate | undefined = rates.find((rate) => rate.includedAdults > 0);
  const acceptsBabies: boolean = ageBands.some((band) => band.code === "babies");
  const needsOption: boolean = options.length > 0 && optionIds.length === 0;
  const isReady: boolean = quote !== undefined && slot.date !== null && slot.start !== null && !needsOption;

  const changeParty = (code: keyof Party, change: number): void => {
    const next: Party = { ...party, [code]: Math.max(0, party[code] + change) };
    const nextQuotes: Quote[] = getQuotes(rates, next);
    const nextQuote: Quote | undefined =
      nextQuotes.find((item) => item.durationMinutes === wantedDuration) ??
      nextQuotes.find((item) => item.isDefault) ??
      nextQuotes[0];
    // Start times depend on the duration, so a new one clears the slot
    if (nextQuote?.durationMinutes !== quote?.durationMinutes) setSlot({ date: null, start: null });
    setParty(next);
  };

  const submit = (): void => {
    if (!quote || slot.date === null || slot.start === null) return;
    const choice = {
      slug, date: slot.date, startMinute: slot.start, durationMinutes: quote.durationMinutes, party, optionIds,
    };
    startTransition(async () => {
      // A successful booking leaves this page, so an answer is always a problem
      setMessage(await bookSlot(choice));
      setSlot({ date: null, start: null });
      setRefreshKey((value) => value + 1);
    });
  };

  const stepStyle: string = "pressable size-11 rounded-md border border-bark text-xl disabled:opacity-30";
  const titleStyle: string = "font-heading text-xl font-semibold tracking-[-0.03em]";

  return (
    <section aria-label="Réservation" className="space-y-8 rounded-lg bg-white p-6 shadow-xl sm:p-8">
      <fieldset>
        <legend className={titleStyle}>1. Votre groupe</legend>
        <ul className="mt-3 divide-y divide-bark/20">
          {ageBands.map((band) => (
            <li key={band.code} className="flex items-center justify-between gap-4 py-2">
              <span>
                {band.label} <span className="text-sm text-neutral-700">({band.ages})</span>
              </span>
              <span className="flex items-center gap-1">
                <button type="button" className={stepStyle} aria-label={`Retirer : ${band.label}`} disabled={party[band.code] === 0} onClick={() => changeParty(band.code, -1)}>
                  −
                </button>
                <output className="w-9 text-center font-bold" aria-label={band.label}>{party[band.code]}</output>
                <button type="button" className={stepStyle} aria-label={`Ajouter : ${band.label}`} disabled={party[band.code] >= 99} onClick={() => changeParty(band.code, 1)}>
                  +
                </button>
              </span>
            </li>
          ))}
        </ul>
        {excludedBands.length > 0 && (
          <p className="mt-3 text-sm font-bold">
            Cette activité n&apos;est pas proposée à : {excludedBands
              .map((band) => (band.code === "babies" ? band.label.toLowerCase() : `${band.label.toLowerCase()} (${band.ages})`))
              .join(", ")}.
          </p>
        )}
        {advisedAge !== null && (
          <p className="mt-3 text-sm font-bold">Cette activité est déconseillée aux enfants de moins de {advisedAge} ans.</p>
        )}
        <p className="mt-3 text-sm">
          {packageRate
            ? `Le prix comprend ${formatCount(packageRate.includedAdults, "adulte")}. Les adultes supplémentaires paient un supplément.`
            : `Les adultes comptent dans la taille du groupe.${acceptsBabies ? " Seuls les enfants de moins de 1 an ne comptent pas." : ""}`}
        </p>
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer font-bold text-bark underline">Plus d&apos;infos</summary>
          <p className="mt-2 rounded-md bg-meadow-light p-3">
            {packageRate
              ? `Le prix comprend jusqu'à ${formatCount(packageRate.includedChildren, "enfant")} et ${formatCount(packageRate.includedAdults, "adulte")}. Les adultes en plus participent aussi à l'activité.${acceptsBabies ? " Les enfants de moins de 1 an ne sont pas comptés." : ""}`
              : adultsInfo}
          </p>
        </details>
      </fieldset>

      {people > 0 && quotes.length === 0 && (
        <p role="alert" className="appear rounded-md bg-meadow-light p-4">
          Ce groupe est trop grand pour une réservation en ligne. Contactez-nous au{" "}
          <a className="font-bold underline" href={FARM.phoneLink}>{FARM.phone}</a> ou à{" "}
          <a className="font-bold underline" href={`mailto:${FARM.email}`}>{FARM.email}</a>.
        </p>
      )}

      {!quote && people === 0 && (
        <p>
          Indiquez votre groupe pour voir les prix et les disponibilités
          {initialDuration !== null && ` pour ${formatDuration(initialDuration)}`}.
        </p>
      )}

      {quote && (
        <>
          <fieldset className="appear">
            <legend className={titleStyle}>2. La durée</legend>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {quotes.map((item) => (
                <label key={item.durationMinutes} className="pressable flex cursor-pointer items-center gap-3 rounded-md border border-bark px-4 py-3 has-checked:bg-bark has-checked:text-white">
                  <input
                    type="radio"
                    name="duration"
                    className="accent-meadow"
                    checked={item.durationMinutes === quote.durationMinutes}
                    onChange={() => {
                      setWantedDuration(item.durationMinutes);
                      setSlot({ date: null, start: null });
                    }}
                  />
                  <span className="flex-1">{formatDuration(item.durationMinutes)}</span>
                  <strong>{formatPrice(item.priceCents)}</strong>
                </label>
              ))}
            </div>
            {isReplaced && wantedDuration !== null && (
              <p className="mt-2 text-sm">La durée de {formatDuration(wantedDuration)} n&apos;est pas proposée pour ce groupe.</p>
            )}
            {notice && <p className="mt-2 text-sm">{notice}</p>}
          </fieldset>

          {options.length > 0 && (
            <fieldset className="appear">
              <legend className={titleStyle}>Votre programme</legend>
              <p className="mt-1 text-sm">Choisissez une ou plusieurs activités. Elles se partagent la durée choisie, sans supplément.</p>
              <div className="mt-3 space-y-2">
                {options.map((option) => (
                  <label key={option.id} className="flex cursor-pointer items-center gap-3 py-1">
                    <input
                      type="checkbox"
                      className="size-5 accent-bark"
                      checked={optionIds.includes(option.id)}
                      onChange={(event) =>
                        setOptionIds(
                          event.target.checked ? [...optionIds, option.id] : optionIds.filter((id) => id !== option.id),
                        )
                      }
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <div className="appear">
            <h2 className={titleStyle}>3. Le jour et l&apos;heure</h2>
            <div className="mt-3">
              <SlotCalendar
                slug={slug}
                durationMinutes={quote.durationMinutes}
                today={today}
                refreshKey={refreshKey}
                date={slot.date}
                startMinute={slot.start}
                onSelect={(date, start) => {
                  setMessage("");
                  setSlot({ date, start });
                }}
              />
            </div>
          </div>

          <div className="appear border-t-2 border-bark pt-5">
            <p className="flex flex-wrap items-baseline justify-between gap-2">
              <span>
                {slot.date && slot.start !== null
                  ? `${formatDate(slot.date)}, ${formatTime(slot.start)} à ${formatTime(slot.start + quote.durationMinutes)}`
                  : "Choisissez un jour et une heure"}
              </span>
              <strong className="text-2xl">{formatPrice(quote.priceCents)}</strong>
            </p>
            {needsOption && slot.start !== null && <p className="mt-2 text-sm">Choisissez au moins une activité dans votre programme.</p>}
            {message && <p role="alert" className="mt-3 appear rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{message}</p>}
            <button
              type="button"
              disabled={!isReady || isPending}
              onClick={submit}
              className="mt-4 w-full pressable rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark disabled:opacity-40"
            >
              {isPending ? "Réservation du créneau…" : "Réserver ce créneau"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
