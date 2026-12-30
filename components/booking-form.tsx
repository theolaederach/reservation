"use client";

import { useState, useTransition } from "react";
import { bookSlot } from "@/app/reservation/actions";
import { forgetVoucher } from "@/app/bons/actions";
import { AdultNotice } from "@/components/adult-notice";
import { GroupPicker } from "@/components/group-picker";
import { PartyPicker } from "@/components/party-picker";
import { SessionPicker } from "@/components/session-picker";
import { SlotCalendar } from "@/components/slot-calendar";
import { hasEnoughAdults } from "@/lib/booking/adults";
import type { AdultRule } from "@/lib/booking/adults";
import { getMaxOptions, isGroupPartyValid, isInvoiced } from "@/lib/booking/groups";
import type { Audience } from "@/lib/booking/groups";
import { countPeople, getQuotes } from "@/lib/booking/pricing";
import type { Party, Quote, Rate } from "@/lib/booking/pricing";
import { SESSION_START } from "@/lib/booking/sessions";
import type { ActivityOption, AgeBand } from "@/lib/content/activities";
import { FARM } from "@/lib/farm";
import { formatCount, formatDate, formatDuration, formatPrice, formatTime } from "@/lib/format";
import { getCreditCents, splitPrice } from "@/lib/vouchers/pricing";
import type { VoucherOffer, VoucherSplit } from "@/lib/vouchers/pricing";

type Props = {
  slug: string;
  // Schools and childcare groups only type two numbers
  audience: Audience;
  adultRule: AdultRule;
  // Text of the farm about the group
  groupNote: string | null;
  rates: Rate[];
  options: ActivityOption[];
  ageBands: AgeBand[];
  excludedBands: AgeBand[];
  // Babies are welcome but never declared
  acceptsBabies: boolean;
  advisedAge: number | null;
  adultsInfo: string;
  initialDuration: number | null;
  today: string;
  // Voucher entered by the customer, when it works for this activity
  voucher: VoucherOffer | null;
};

// The picker of the groups already shows their own rule
const NO_ADULT_RULE: AdultRule = { childrenPerAdult: null, guidedChildren: 0 };
const EMPTY_PARTY: Party = { babies: 0, children: 0, juniors: 0, teens: 0, adults: 0 };

/**
 * Start with the group of a voucher, without the ages that the activity no longer accepts.
 *
 * Args :
 * voucher (VoucherOffer | null): voucher entered by the customer.
 * ageBands (AgeBand[]): age bands accepted by the activity.
 *
 * Return :
 * The first group (Party)
 */
function getInitialParty(voucher: VoucherOffer | null, ageBands: AgeBand[]): Party {
  const given: Party | null = voucher?.party ?? null;
  if (!given) return EMPTY_PARTY;
  return ageBands.reduce((party, band) => ({ ...party, [band.code]: given[band.code] }), EMPTY_PARTY);
}

/**
 * Booking form: group, duration, programme, then day and time.
 *
 * Args :
 * props (Props): activity data prepared by the server.
 *
 * Return :
 * The form (JSX.Element)
 */
export function BookingForm({ slug, audience, adultRule, groupNote, rates, options, ageBands, excludedBands, acceptsBabies, advisedAge, adultsInfo, initialDuration, today, voucher }: Props) {
  const [party, setParty] = useState<Party>(() => getInitialParty(voucher, ageBands));
  const [wantedDuration, setWantedDuration] = useState<number | null>(voucher?.durationMinutes ?? initialDuration);
  const [optionIds, setOptionIds] = useState<number[]>([]);
  const [slot, setSlot] = useState<{ date: string | null; start: number | null }>({ date: null, start: null });
  const [message, setMessage] = useState<string>("");
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const [isPending, startTransition] = useTransition();

  const isGroup: boolean = isInvoiced(audience);
  // Adults alone are not a group of children yet
  const people: number = isGroup && party.children === 0 ? 0 : countPeople(party);
  const quotes: Quote[] = people === 0 ? [] : getQuotes(rates, party);
  // Keep the wanted duration when the group allows it, otherwise use the recommended one
  const quote: Quote | undefined =
    quotes.find((item) => item.durationMinutes === wantedDuration) ?? quotes.find((item) => item.isDefault) ?? quotes[0];
  const isReplaced: boolean = quote !== undefined && wantedDuration !== null && quote.durationMinutes !== wantedDuration;
  const notice: string | null = quotes.find((item) => item.notice)?.notice ?? null;
  const packageRate: Rate | undefined = rates.find((rate) => rate.includedAdults > 0);
  // Several families share the same date, so there is no time to choose
  const familyRate: Rate | undefined = rates.find((rate) => rate.family);
  const maxOptions: number = (quote && getMaxOptions(rates, quote.durationMinutes)) ?? options.length;
  const hasTooManyOptions: boolean = optionIds.length > maxOptions;
  const needsOption: boolean = options.length > 0 && optionIds.length === 0;
  const split: VoucherSplit | null = voucher && quote ? splitPrice(quote.priceCents, getCreditCents(voucher, rates)) : null;
  const isReady: boolean = quote !== undefined && slot.date !== null && slot.start !== null && !needsOption && !hasTooManyOptions
    && (isGroup ? isGroupPartyValid(party, adultRule.childrenPerAdult) : hasEnoughAdults(party, adultRule));

  const changeParty = (next: Party): void => {
    const nextQuotes: Quote[] = getQuotes(rates, next);
    const nextQuote: Quote | undefined =
      nextQuotes.find((item) => item.durationMinutes === wantedDuration) ??
      nextQuotes.find((item) => item.isDefault) ??
      nextQuotes[0];
    // Start times depend on the duration, and free seats on the group, so a change clears the slot
    if (familyRate || nextQuote?.durationMinutes !== quote?.durationMinutes) setSlot({ date: null, start: null });
    setParty(next);
  };

  const select = (date: string | null, start: number | null): void => {
    setMessage("");
    setSlot({ date, start });
  };

  const submit = (): void => {
    if (!quote || slot.date === null || slot.start === null) return;
    const choice = {
      slug, date: slot.date, startMinute: slot.start, durationMinutes: quote.durationMinutes, party, optionIds,
      usesVoucher: voucher !== null,
    };
    startTransition(async () => {
      // A successful booking leaves this page, so an answer is always a problem
      setMessage(await bookSlot(choice));
      setSlot({ date: null, start: null });
      setRefreshKey((value) => value + 1);
    });
  };

  const titleStyle: string = "font-heading text-xl font-semibold tracking-[-0.03em]";

  return (
    <section aria-label="Réservation" className="space-y-8 rounded-lg bg-white p-6 shadow-xl sm:p-8">
      {voucher && (
        <div className="rounded-md bg-meadow-light p-4">
          <p className="font-bold">Bon {voucher.code} appliqué</p>
          <p className="mt-1 text-sm">
            {voucher.party
              ? "Le groupe et la durée sont déjà remplis. Vous pouvez les modifier et payer la différence."
              : `Réduction de ${formatPrice(voucher.valueCents)}.`}{" "}
            Le bon s&apos;utilise en une seule fois, pour une date jusqu&apos;au {formatDate(voucher.expiresOn)}.
          </p>
          <button type="button" disabled={isPending} className="mt-2 text-sm text-bark underline" onClick={() => startTransition(() => forgetVoucher())}>
            Réserver sans ce bon
          </button>
        </div>
      )}
      <fieldset>
        <legend className={titleStyle}>1. Votre groupe</legend>
        {isGroup
          ? <GroupPicker audience={audience} childrenPerAdult={adultRule.childrenPerAdult} party={party} onChange={changeParty} />
          : <PartyPicker ageBands={ageBands} party={party} onChange={changeParty} />}
        <AdultNotice party={party} rule={isGroup ? NO_ADULT_RULE : adultRule} note={groupNote} />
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
        {!isGroup && (familyRate ? (
          <p className="mt-3 text-sm">
            {formatCount(familyRate.includedAdults, "adulte")} par famille {familyRate.includedAdults > 1 ? "participent" : "participe"} gratuitement
            avec au moins un enfant de 1 an ou plus. Sans enfant, chaque adulte paie {formatPrice(familyRate.extraAdultCents)}.
            {acceptsBabies ? " Les enfants de moins de 1 an sont gratuits, ne les indiquez pas." : ""}
          </p>
        ) : (
          <>
          <p className="mt-3 text-sm">
            {packageRate
              ? `Le prix comprend ${formatCount(packageRate.includedAdults, "adulte")}. Les adultes supplémentaires paient un supplément.`
              : `Les adultes comptent dans la taille du groupe.${acceptsBabies ? " Seuls les enfants de moins de 1 an ne comptent pas, ne les indiquez pas." : ""}`}
          </p>
          <details className="mt-1 text-sm">
            <summary className="cursor-pointer font-bold text-bark underline">Plus d&apos;infos</summary>
            <p className="mt-2 rounded-md bg-meadow-light p-3">
              {packageRate
                ? `Le prix comprend jusqu'à ${formatCount(packageRate.includedChildren, "enfant")} et ${formatCount(packageRate.includedAdults, "adulte")}. Les adultes en plus participent aussi à l'activité.${acceptsBabies ? " Les enfants de moins de 1 an ne sont pas comptés." : ""}`
                : adultsInfo}
            </p>
          </details>
          </>
        ))}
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
          {!familyRate && (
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
          )}

          {options.length > 0 && (
            <fieldset className="appear">
              <legend className={titleStyle}>Votre programme</legend>
              <p className="mt-1 text-sm">
                {maxOptions < options.length ? `Choisissez jusqu'à ${formatCount(maxOptions, "activité")}.` : "Choisissez une ou plusieurs activités."}{" "}
                Elles se partagent la durée choisie, sans supplément.
              </p>
              {hasTooManyOptions && (
                <p role="alert" className="mt-2 text-sm font-bold text-red-900">
                  Cette durée permet {formatCount(maxOptions, "activité")} au maximum. Décochez-en ou choisissez une durée plus longue.
                </p>
              )}
              <div className="mt-3 space-y-2">
                {options.map((option) => (
                  <label key={option.id} className="flex cursor-pointer items-center gap-3 py-1">
                    <input
                      type="checkbox"
                      className="size-5 accent-bark"
                      checked={optionIds.includes(option.id)}
                      disabled={!optionIds.includes(option.id) && optionIds.length >= maxOptions}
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
            <h2 className={titleStyle}>{familyRate ? "2. Le samedi, de 9h30 à 11h30" : "3. Le jour et l'heure"}</h2>
            <div className="mt-3">
              {familyRate ? (
                <SessionPicker people={people} refreshKey={refreshKey} date={slot.date} onSelect={(date) => select(date, SESSION_START)} />
              ) : (
                <SlotCalendar
                  slug={slug}
                  durationMinutes={quote.durationMinutes}
                  today={today}
                  refreshKey={refreshKey}
                  date={slot.date}
                  startMinute={slot.start}
                  onSelect={select}
                />
              )}
            </div>
          </div>

          <div className="appear border-t-2 border-bark pt-5">
            <p className="flex flex-wrap items-baseline justify-between gap-2">
              <span>
                {slot.date && slot.start !== null
                  ? `${formatDate(slot.date)}, ${formatTime(slot.start)} à ${formatTime(slot.start + quote.durationMinutes)}`
                  : familyRate ? "Choisissez un samedi" : "Choisissez un jour et une heure"}
              </span>
              <strong className="text-2xl">{formatPrice(quote.priceCents)}</strong>
            </p>
            {split && (
              <>
                <p className="mt-1 flex justify-between gap-2"><span>Bon</span><span>- {formatPrice(split.coveredCents)}</span></p>
                <p className="mt-1 flex items-baseline justify-between gap-2 font-bold"><span>À payer</span><span className="text-2xl">{formatPrice(split.dueCents)}</span></p>
                {split.lostCents > 0 && (
                  <p role="alert" className="mt-3 rounded-md border border-bark p-3 text-sm">
                    <strong>Attention :</strong> votre bon vaut {formatPrice(split.lostCents + split.coveredCents)}. La différence de{" "}
                    {formatPrice(split.lostCents)} n&apos;est pas rendue et le bon ne pourra plus servir.
                  </p>
                )}
              </>
            )}
            {needsOption && slot.start !== null && <p className="mt-2 text-sm">Choisissez au moins une activité dans votre programme.</p>}
            {message && <p role="alert" className="mt-3 appear rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{message}</p>}
            <button
              type="button"
              disabled={!isReady || isPending}
              onClick={submit}
              className="mt-4 w-full pressable rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark disabled:opacity-40"
            >
              {isPending ? "Réservation en cours…" : familyRate ? "Réserver ce samedi" : "Réserver ce créneau"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
