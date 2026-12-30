"use client";

import { useState, useTransition } from "react";
import { prepareVoucher } from "@/app/bons/actions";
import { AdultNotice } from "@/components/adult-notice";
import { PartyPicker } from "@/components/party-picker";
import { isBlocked, RemainingSteps } from "@/components/remaining-steps";
import type { Step } from "@/components/remaining-steps";
import { hasEnoughAdults } from "@/lib/booking/adults";
import type { AdultRule } from "@/lib/booking/adults";
import { countPeople, getQuotes } from "@/lib/booking/pricing";
import type { AgeCode, Party, Quote, Rate } from "@/lib/booking/pricing";
import type { AgeBand } from "@/lib/content/activities";
import { FARM } from "@/lib/farm";
import { formatDuration, formatPrice } from "@/lib/format";

export type VoucherActivity = { slug: string; title: string; rates: Rate[]; excludedAges: AgeCode[]; adultRule: AdultRule; groupNote: string | null };

const EMPTY_PARTY: Party = { babies: 0, children: 0, juniors: 0, teens: 0, adults: 0 };
const INPUT_STYLE = "mt-3 w-full rounded-md border border-bark bg-white px-3 py-2.5";

/**
 * Choice of what a voucher gives: activity, group, duration and message.
 *
 * Args :
 * activities (VoucherActivity[]): activities open to booking.
 * ageBands (AgeBand[]): age bands that count in a group.
 * maxMessageLength (number): longest message.
 *
 * Return :
 * The form (JSX.Element)
 */
export function VoucherForm({ activities, ageBands, maxMessageLength }: { activities: VoucherActivity[]; ageBands: AgeBand[]; maxMessageLength: number }) {
  const [slug, setSlug] = useState<string>("");
  const [party, setParty] = useState<Party>(EMPTY_PARTY);
  const [wantedDuration, setWantedDuration] = useState<number | null>(null);
  const [recipientMessage, setRecipientMessage] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [isPending, startTransition] = useTransition();

  const activity: VoucherActivity | undefined = activities.find((item) => item.slug === slug);
  const quotes: Quote[] = activity ? getQuotes(activity.rates, party) : [];
  const quote: Quote | undefined =
    quotes.find((item) => item.durationMinutes === wantedDuration) ?? quotes.find((item) => item.isDefault) ?? quotes[0];
  // The button only shows with a price, so nothing else can be missing
  const hasAdults: boolean = !activity || hasEnoughAdults(party, activity.adultRule);
  const steps: Step[] = [
    { id: "adults", done: "Adultes en nombre suffisant", todo: hasAdults ? null : "Ajoutez des adultes : il en manque pour ce groupe." },
  ];
  const titleStyle: string = "font-heading text-xl font-semibold";

  const changeActivity = (nextSlug: string): void => {
    const excluded: AgeCode[] = activities.find((item) => item.slug === nextSlug)?.excludedAges ?? [];
    setSlug(nextSlug);
    // Ages refused by the new activity are no longer shown, so they must not stay counted
    setParty(excluded.reduce((group, band) => ({ ...group, [band]: 0 }), party));
  };

  const submit = (): void => {
    if (!quote) return;
    // A success shows the next step, so an answer is always a problem
    startTransition(async () => setError(await prepareVoucher({ slug, party, durationMinutes: quote.durationMinutes, recipientMessage })));
  };

  return (
    <section aria-label="Contenu du bon" className="space-y-8 rounded-lg bg-white p-6 shadow-xl sm:p-8">
      <label className={`block ${titleStyle}`}>
        1. L&apos;activité
        <select value={slug} onChange={(event) => changeActivity(event.target.value)} className={`${INPUT_STYLE} font-sans text-base font-normal`}>
          <option value="" disabled>Choisissez une activité</option>
          {activities.map((item) => <option key={item.slug} value={item.slug}>{item.title}</option>)}
        </select>
      </label>

      {activity && (
        <fieldset>
          <legend className={titleStyle}>2. Le groupe</legend>
          <PartyPicker ageBands={ageBands.filter((band) => !activity.excludedAges.includes(band.code))} party={party} onChange={setParty} />
          <AdultNotice party={party} rule={activity.adultRule} note={activity.groupNote} />
          {!activity.excludedAges.includes("babies") && <p className="mt-3 text-sm">Les enfants de moins de 1 an sont gratuits, ne les indiquez pas.</p>}
          <p className="mt-3 text-sm">Le bénéficiaire pourra ajouter des personnes ou du temps, et payer la différence.</p>
        </fieldset>
      )}

      {activity && countPeople(party) > 0 && !quote && (
        <p role="alert" className="rounded-md bg-meadow-light p-4">
          Ce groupe est trop grand pour un bon en ligne. Contactez-nous au{" "}
          <a className="font-bold underline" href={FARM.phoneLink}>{FARM.phone}</a>.
        </p>
      )}

      {quote && (
        <>
          <fieldset>
            <legend className={titleStyle}>3. La durée</legend>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {quotes.map((item) => (
                <label key={item.durationMinutes} className="pressable flex cursor-pointer items-center gap-3 rounded-md border border-bark px-4 py-3 has-checked:bg-bark has-checked:text-white">
                  <input type="radio" name="duration" className="accent-meadow" checked={item.durationMinutes === quote.durationMinutes} onChange={() => setWantedDuration(item.durationMinutes)} />
                  <span className="flex-1">{formatDuration(item.durationMinutes)}</span>
                  <strong>{formatPrice(item.priceCents)}</strong>
                </label>
              ))}
            </div>
          </fieldset>
          <label className={`block ${titleStyle}`}>
            4. Un message pour le bénéficiaire (facultatif)
            <textarea rows={3} maxLength={maxMessageLength} placeholder="Joyeux anniversaire Léa ! Profite bien de cette journée à la ferme." value={recipientMessage} onChange={(event) => setRecipientMessage(event.target.value)} className={`${INPUT_STYLE} font-sans text-base font-normal placeholder:text-neutral-500`} />
            <span className="block font-sans text-sm font-normal">Il apparaît sur le bon imprimé. {recipientMessage.length}/{maxMessageLength} caractères.</span>
          </label>
          <div className="border-t-2 border-bark pt-5">
            <p className="flex items-baseline justify-between gap-2"><span>Prix du bon</span><strong className="text-2xl">{formatPrice(quote.priceCents)}</strong></p>
            {error && <p role="alert" className="mt-3 rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{error}</p>}
            <button type="button" disabled={isPending || isBlocked(steps)} aria-describedby="voucher-steps" onClick={submit} className="pressable mt-4 w-full rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark disabled:opacity-40">
              {isPending ? "Un instant…" : "Continuer"}
            </button>
            <RemainingSteps id="voucher-steps" steps={steps} />
          </div>
        </>
      )}
    </section>
  );
}
