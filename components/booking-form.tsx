"use client";

import { useMemo, useState, useTransition } from "react";
import { bookSlot } from "@/app/reservation/actions";
import { forgetVoucher } from "@/app/bons/actions";
import { AdultNotice } from "@/components/adult-notice";
import { GroupPicker } from "@/components/group-picker";
import { PartyPicker } from "@/components/party-picker";
import { isBlocked, RemainingSteps } from "@/components/remaining-steps";
import type { Step } from "@/components/remaining-steps";
import { SessionPicker } from "@/components/session-picker";
import { SlotCalendar } from "@/components/slot-calendar";
import { hasEnoughAdults } from "@/lib/booking/adults";
import type { AdultRule } from "@/lib/booking/adults";
import { getMaxOptions, isGroupPartyValid, isInvoiced } from "@/lib/booking/groups";
import type { Audience } from "@/lib/booking/groups";
import { canAddOption, GIFTS, isProgrammeComplete, listOffered, listProgrammes } from "@/lib/booking/programmes";
import type { Formula, Gift } from "@/lib/booking/programmes";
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
  // What each duration offers, empty when nothing depends on it
  formulas: Formula[];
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
 * Explain how to fill a programme.
 *
 * Args :
 * formula (Formula): formula of the chosen duration.
 * programmes (number[][]): complete programmes of the formula.
 * offered (ActivityOption[]): choices of the formula.
 *
 * Return :
 * The explanation in French (string)
 */
function describeChoice(formula: Formula, programmes: number[][], offered: ActivityOption[]): string {
  const alone: string[] = offered
    .filter((option) => programmes.some((programme) => programme.length === 1 && programme[0] === option.id))
    .map((option) => option.label);
  const size: number = formula.requiredOptions ?? 1;
  if (size === 1) return "Choisissez 1 activité, sans supplément.";
  const start: string = `Choisissez ${formatCount(size, "activité")}, sans supplément.`;
  if (alone.length === 0) return start;
  return `${start} ${alone.length > 1 ? "Ces activités remplissent chacune" : "Cette activité remplit"} toute la durée à elle seule : ${alone.join(", ")}.`;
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
export function BookingForm({ slug, audience, adultRule, groupNote, rates, options, formulas, ageBands, excludedBands, acceptsBabies, advisedAge, adultsInfo, initialDuration, today, voucher }: Props) {
  const [party, setParty] = useState<Party>(() => getInitialParty(voucher, ageBands));
  const [wantedDuration, setWantedDuration] = useState<number | null>(voucher?.durationMinutes ?? initialDuration);
  const [optionIds, setOptionIds] = useState<number[]>([]);
  const [gift, setGift] = useState<Gift | null>(null);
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
  const formula: Formula | undefined = formulas.find((item) => item.durationMinutes === quote?.durationMinutes);
  // Null when every choice goes with the others
  const programmes: number[][] | null = useMemo(
    () => (formula && formula.requiredOptions !== null ? listProgrammes(formula) : null), [formula],
  );
  const offered: ActivityOption[] = formula && programmes ? options.filter((option) => listOffered(formula).includes(option.id)) : options;
  const isProgrammeReady: boolean = !formula || !programmes || isProgrammeComplete(formula, optionIds);
  const endsAtClosing: boolean = options.some((option) => option.endsAtClosing && optionIds.includes(option.id));
  const needsGift: boolean = Boolean(formula?.offersGift) && gift === null;
  const maxOptions: number = (quote && getMaxOptions(rates, quote.durationMinutes)) ?? options.length;
  const hasTooManyOptions: boolean = optionIds.length > maxOptions;
  const needsOption: boolean = options.length > 0 && optionIds.length === 0;
  const split: VoucherSplit | null = voucher && quote ? splitPrice(quote.priceCents, getCreditCents(voucher, rates)) : null;
  const hasValidAdults: boolean = isGroup ? isGroupPartyValid(party, adultRule.childrenPerAdult) : hasEnoughAdults(party, adultRule);
  const missingOptions: number = (formula?.requiredOptions ?? 0) - optionIds.length;
  let programmeTodo: string | null = null;
  if (needsOption) programmeTodo = programmes ? "Choisissez les activités de votre programme." : "Choisissez au moins une activité dans votre programme.";
  else if (hasTooManyOptions) programmeTodo = `Décochez des activités : cette durée en permet ${maxOptions} au maximum.`;
  else if (!isProgrammeReady) {
    programmeTodo = missingOptions > 0
      ? `Complétez votre programme : il manque ${formatCount(missingOptions, "activité")}.`
      : "Modifiez votre programme : ces activités ne vont pas ensemble.";
  }
  const day: string = familyRate ? "samedi" : "jour";
  // In the order of the page. The button works once nothing is left to do
  const steps: Step[] = [
    {
      id: "adults", done: isGroup ? "Accompagnants en nombre suffisant" : "Adultes en nombre suffisant",
      todo: hasValidAdults ? null : `Ajoutez des ${isGroup ? "accompagnants" : "adultes"} : il en manque pour ce groupe.`,
    },
    ...(options.length > 0 ? [{ id: "programme", done: "Programme complet", todo: programmeTodo }] : []),
    ...(formula?.offersGift ? [{ id: "gift", done: "Cadeau choisi", todo: needsGift ? "Choisissez le cadeau des enfants." : null }] : []),
    { id: "day", done: `${familyRate ? "Samedi" : "Jour"} choisi`, todo: slot.date === null ? `Choisissez un ${day}.` : null },
    // The time only shows once a day is chosen
    ...(slot.date !== null && !familyRate
      ? [{ id: "time", done: "Heure choisie", todo: slot.start === null ? "Choisissez une heure de début." : null }]
      : []),
  ];

  // A programme only suits the duration it was chosen for
  const clearProgramme = (): void => {
    if (formulas.length === 0) return;
    setOptionIds([]);
    setGift(null);
  };

  const toggleOption = (option: ActivityOption, isChecked: boolean): void => {
    setOptionIds(isChecked ? [...optionIds, option.id] : optionIds.filter((id) => id !== option.id));
    // This choice changes the possible start times
    if (option.endsAtClosing) setSlot({ date: null, start: null });
  };

  const canCheck = (option: ActivityOption): boolean =>
    programmes ? canAddOption(programmes, optionIds, option.id) : optionIds.length < maxOptions;

  const changeParty = (next: Party): void => {
    const nextQuotes: Quote[] = getQuotes(rates, next);
    const nextQuote: Quote | undefined =
      nextQuotes.find((item) => item.durationMinutes === wantedDuration) ??
      nextQuotes.find((item) => item.isDefault) ??
      nextQuotes[0];
    // Start times depend on the duration, and free seats on the group, so a change clears the slot
    if (familyRate || nextQuote?.durationMinutes !== quote?.durationMinutes) setSlot({ date: null, start: null });
    if (nextQuote?.durationMinutes !== quote?.durationMinutes) clearProgramme();
    setParty(next);
  };

  const select = (date: string | null, start: number | null): void => {
    setMessage("");
    setSlot({ date, start });
  };

  const submit = (): void => {
    if (!quote || slot.date === null || slot.start === null) return;
    const choice = {
      slug, date: slot.date, startMinute: slot.start, durationMinutes: quote.durationMinutes, party, optionIds, gift,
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
                        clearProgramme();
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
              {formula?.info && <p className="mt-3 rounded-md bg-meadow-light p-3 text-sm">{formula.info}</p>}
            </fieldset>
          )}

          {options.length > 0 && (
            <fieldset className="appear">
              <legend className={titleStyle}>Votre programme</legend>
              <p className="mt-1 text-sm">
                {formula && programmes
                  ? describeChoice(formula, programmes, offered)
                  : `${maxOptions < options.length ? `Choisissez jusqu'à ${formatCount(maxOptions, "activité")}.` : "Choisissez une ou plusieurs activités."} Elles se partagent la durée choisie, sans supplément.`}
              </p>
              {hasTooManyOptions && (
                <p role="alert" className="mt-2 text-sm font-bold text-red-900">
                  Cette durée permet {formatCount(maxOptions, "activité")} au maximum. Décochez-en ou choisissez une durée plus longue.
                </p>
              )}
              <div className="mt-3 space-y-2">
                {offered.map((option) => (
                  <label key={option.id} className="flex cursor-pointer items-center gap-3 py-1 has-disabled:cursor-default has-disabled:opacity-50">
                    <input
                      type="checkbox"
                      className="size-5 accent-bark"
                      checked={optionIds.includes(option.id)}
                      disabled={!optionIds.includes(option.id) && !canCheck(option)}
                      onChange={(event) => toggleOption(option, event.target.checked)}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
              {programmes && offered.some((option) => !optionIds.includes(option.id) && !canCheck(option)) && (
                <p className="mt-2 text-sm">
                  {isProgrammeReady ? "Votre programme est complet." : "Les activités grisées ne vont pas avec votre choix."} Décochez une activité pour en changer.
                </p>
              )}
              {offered.filter((option) => option.endsAtClosing).map((option) => (
                <p key={option.id} className="mt-2 text-sm">
                  {option.label} : uniquement le soir. Seuls les créneaux qui se terminent à la fermeture de la ferme sont alors proposés.
                </p>
              ))}
            </fieldset>
          )}

          {formula?.offersGift && (
            <fieldset className="appear">
              <legend className={titleStyle}>Le cadeau des enfants</legend>
              <p className="mt-1 text-sm">Chaque enfant repart avec ce cadeau. Vous pourrez encore changer d&apos;avis sur place.</p>
              <div className="mt-3 space-y-2">
                {(Object.keys(GIFTS) as Gift[]).map((code) => (
                  <label key={code} className="flex cursor-pointer items-center gap-3 py-1">
                    <input type="radio" name="gift" className="size-5 accent-bark" checked={gift === code} onChange={() => setGift(code)} />
                    {GIFTS[code]}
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
                  endsAtClosing={endsAtClosing}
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
            {message && <p role="alert" className="mt-3 appear rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{message}</p>}
            <button
              type="button"
              disabled={isBlocked(steps) || isPending}
              aria-describedby="booking-steps"
              onClick={submit}
              className="mt-4 w-full pressable rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark disabled:opacity-40"
            >
              {isPending ? "Réservation en cours…" : familyRate ? "Réserver ce samedi" : "Réserver ce créneau"}
            </button>
            <RemainingSteps id="booking-steps" steps={steps} />
          </div>
        </>
      )}
    </section>
  );
}
