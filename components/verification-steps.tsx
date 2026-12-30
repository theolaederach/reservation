"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import type { ReactNode } from "react";
import { normaliseContact, validateContact } from "@/lib/booking/contact";
import type { ContactErrors, ContactFields } from "@/lib/booking/contact";
import type { CodeState, ContactState } from "@/lib/checkout";
import { FARM } from "@/lib/farm";
import { formatPrice } from "@/lib/format";

const INPUT_STYLE = "mt-1 w-full rounded-md border border-bark bg-white px-3 py-2.5 aria-invalid:border-red-800";
const BUTTON_STYLE = "w-full pressable rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark disabled:cursor-not-allowed disabled:bg-neutral-500 disabled:opacity-60";
const LINK_STYLE = "text-bark underline disabled:opacity-40";
const EMPTY_CONTACT: ContactFields = { name: "", email: "", phone: "", comment: "" };
// Time for a click to finish before an error message moves the page
const BLUR_DELAY_MS = 200;

export type CheckoutActions = {
  submitContact: (previous: ContactState, form: FormData) => Promise<ContactState>;
  submitCode: (previous: CodeState, form: FormData) => Promise<CodeState>;
  resendCode: () => Promise<CodeState>;
  // Opens the payment page, so an answer is always a problem
  pay: () => Promise<string>;
};

export type CheckoutTexts = {
  commentHelp: string;
  // Rules to know before accepting the terms
  rules: string[];
  paymentHelp: string;
};

/**
 * Label, help and error message around an input.
 *
 * Args :
 * id (string): identifier of the input.
 * label (string): visible name.
 * error (string | undefined): problem to show.
 * children (ReactNode): the input.
 *
 * Return :
 * The field (JSX.Element)
 */
function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="font-bold">{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="appear mt-1 text-sm text-red-900">{error}</p>}
    </div>
  );
}

/**
 * Form for the customer's details and consents.
 *
 * Args :
 * initial (ContactFields): values already known.
 * texts (CheckoutTexts): explanations that depend on what is bought.
 * submitContact (function): action that saves the details.
 * onSubmitted (function): called once the server accepted the details.
 *
 * Return :
 * The form (JSX.Element)
 */
function ContactForm({
  initial,
  texts,
  submitContact,
  onSubmitted,
}: {
  initial: ContactFields;
  texts: CheckoutTexts;
  submitContact: CheckoutActions["submitContact"];
  onSubmitted: () => void;
}) {
  // Result of the checks made in the browser, undefined for a corrected field
  const [checked, setChecked] = useState<ContactErrors>({});
  const [state, action, isPending] = useActionState<ContactState, FormData>(
    async (previous, form) => {
      // The answer of the server replaces the checks of the browser
      setChecked({});
      const next: ContactState = await submitContact(previous, form);
      if (Object.keys(next.errors).length === 0 && !next.message) onSubmitted();
      return next;
    },
    { errors: {}, message: "", values: { ...initial, newsletter: false, terms: false } },
  );
  const [hasAccepted, setHasAccepted] = useState<boolean>(false);
  const { values } = state;
  const errors: ContactState["errors"] = { ...state.errors, ...checked };
  const errorProps = (id: keyof ContactState["errors"]) =>
    errors[id] ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};

  /**
   * Check one field while the customer fills in the form.
   *
   * Args :
   * target (EventTarget): input that changed or lost the focus.
   * isLeaving (boolean): true to show a new error, false to only remove a corrected one.
   *
   * Return :
   * Nothing (void)
   */
  const checkField = (target: EventTarget, isLeaving: boolean): void => {
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    // The consents are not contact fields
    if (!(target.name in EMPTY_CONTACT)) return;
    const id = target.name as keyof ContactFields;
    const contact: ContactFields = normaliseContact({ ...EMPTY_CONTACT, [id]: target.value });
    // An empty field is only a problem once the form is sent
    if (contact[id] === "") return;
    const error: string | undefined = validateContact(contact)[id];
    if (isLeaving || !error) setChecked((previous) => ({ ...previous, [id]: error }));
  };

  return (
    <form
      action={action}
      noValidate
      className="appear space-y-5"
      onChange={(event) => checkField(event.target, false)}
      onBlur={(event) => {
        const target: EventTarget = event.target;
        window.setTimeout(() => checkField(target, true), BLUR_DELAY_MS);
      }}
    >
      <h2 className="text-2xl font-semibold">Vos coordonnées</h2>
      <Field id="name" label="Prénom et nom" error={errors.name}>
        <input id="name" name="name" autoComplete="name" maxLength={120} defaultValue={values.name} className={INPUT_STYLE} {...errorProps("name")} />
      </Field>
      <Field id="email" label="Adresse courriel" error={errors.email}>
        <input id="email" name="email" type="email" autoComplete="email" maxLength={254} defaultValue={values.email} className={INPUT_STYLE} {...errorProps("email")} />
      </Field>
      <Field id="phone" label="Téléphone" error={errors.phone}>
        <input id="phone" name="phone" type="tel" autoComplete="tel" maxLength={30} defaultValue={values.phone} className={INPUT_STYLE} {...errorProps("phone")} />
      </Field>
      <Field id="comment" label="Message pour la ferme (facultatif)" error={errors.comment}>
        <p className="text-sm">{texts.commentHelp}</p>
        <textarea id="comment" name="comment" rows={3} maxLength={1000} defaultValue={values.comment} className={INPUT_STYLE} {...errorProps("comment")} />
      </Field>

      <div className="rounded-md bg-meadow-light p-4 text-sm">
        <p className="font-bold">À savoir</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {texts.rules.map((rule) => <li key={rule}>{rule}</li>)}
        </ul>
      </div>

      <div className="space-y-3">
        <label className="flex gap-3">
          <input type="checkbox" name="terms" autoComplete="off" defaultChecked={values.terms} onChange={(event) => setHasAccepted(event.target.checked)} className="mt-0.5 size-5 shrink-0 accent-bark" {...errorProps("terms")} />
          <span>
            J&apos;accepte les conditions de réservation et j&apos;ai lu la politique de confidentialité (
            <Link href="/conditions" target="_blank" className="underline">lire les textes</Link>).
          </span>
        </label>
        {errors.terms && <p id="terms-error" className="text-sm text-red-900">{errors.terms}</p>}
        <label className="flex gap-3">
          <input type="checkbox" name="newsletter" defaultChecked={values.newsletter} className="mt-0.5 size-5 shrink-0 accent-bark" />
          <span>Je souhaite recevoir la newsletter de la ferme (facultatif).</span>
        </label>
      </div>

      {state.message && <p role="alert" className="appear rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{state.message}</p>}
      {!hasAccepted && <p id="terms-hint" className="text-sm">Acceptez les conditions de réservation pour continuer.</p>}
      <button type="submit" disabled={isPending || !hasAccepted} aria-describedby={hasAccepted ? undefined : "terms-hint"} className={BUTTON_STYLE}>
        {isPending ? "Envoi…" : "Continuer"}
      </button>
    </form>
  );
}

/**
 * Form for the code received by email.
 *
 * Args :
 * email (string): address that received the code.
 * actions (CheckoutActions): actions that check and send the code.
 * onEdit (function): called to correct the details.
 *
 * Return :
 * The form (JSX.Element)
 */
function CodeForm({ email, actions, onEdit }: { email: string; actions: CheckoutActions; onEdit: () => void }) {
  const [resent, setResent] = useState<CodeState | null>(null);
  const [state, action, isChecking] = useActionState<CodeState, FormData>(
    (previous, form) => {
      setResent(null);
      return actions.submitCode(previous, form);
    },
    { message: "", isError: false },
  );
  const [isSending, startSending] = useTransition();
  const shown: CodeState = resent ?? state;

  return (
    <form action={action} noValidate className="appear space-y-5">
      <h2 className="text-2xl font-semibold">Confirmez votre adresse</h2>
      <p>
        Un code à 6 chiffres a été envoyé à <strong className="break-all">{email}</strong>. Vérifiez aussi vos courriers
        indésirables.
      </p>
      <Field id="code" label="Code reçu">
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          autoFocus
          className={`${INPUT_STYLE} text-center text-2xl tracking-[0.4em]`}
        />
      </Field>
      <p role="status" className={shown.isError ? "text-red-900" : ""}>{shown.message}</p>
      <button type="submit" disabled={isChecking} className={BUTTON_STYLE}>{isChecking ? "Vérification…" : "Confirmer"}</button>
      <div className="flex flex-wrap justify-between gap-3">
        <button type="button" disabled={isSending} className={LINK_STYLE} onClick={() => startSending(async () => setResent(await actions.resendCode()))}>
          Renvoyer un code
        </button>
        <button type="button" className={LINK_STYLE} onClick={onEdit}>Modifier mes coordonnées</button>
      </div>
    </form>
  );
}

/**
 * Button that opens the payment page, or confirms when a voucher pays everything.
 *
 * Args :
 * priceCents (number): amount to pay in centimes.
 * isAvailable (boolean): true when the payment service is configured.
 * help (string): explanation above the button.
 * pay (function): action that opens the payment page.
 *
 * Return :
 * The button (JSX.Element)
 */
function PaymentForm({ priceCents, isAvailable, help, pay }: { priceCents: number; isAvailable: boolean; help: string; pay: CheckoutActions["pay"] }) {
  const isFree: boolean = priceCents === 0;
  const [message, action, isPending] = useActionState<string, FormData>(() => pay(), "");
  if (!isAvailable && !isFree) {
    return (
      <p role="alert" className="rounded-md bg-meadow-light p-4">
        Le paiement en ligne est indisponible pour le moment. Contactez-nous au {FARM.phone}.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <p className="text-sm">{isFree ? "Votre bon couvre tout le montant : il n'y a rien à payer." : help}</p>
      {message && <p role="alert" className="appear rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{message}</p>}
      <button type="submit" disabled={isPending} className={BUTTON_STYLE}>
        {isPending ? "Un instant…" : isFree ? "Confirmer la réservation" : `Payer ${formatPrice(priceCents)}`}
      </button>
    </form>
  );
}

/**
 * Details, then code, then confirmation that the email is verified.
 *
 * Args :
 * initial (ContactFields): values to prefill.
 * savedEmail (string | null): address already saved for this purchase.
 * isVerified (boolean): true when the address is verified.
 * priceCents (number): amount to pay in centimes.
 * isPaymentAvailable (boolean): true when the payment service is configured.
 * texts (CheckoutTexts): explanations that depend on what is bought.
 * actions (CheckoutActions): actions of each step.
 *
 * Return :
 * The current step (JSX.Element)
 */
export function VerificationSteps({
  initial,
  savedEmail,
  isVerified,
  priceCents,
  isPaymentAvailable,
  texts,
  actions,
}: {
  initial: ContactFields;
  savedEmail: string | null;
  isVerified: boolean;
  priceCents: number;
  isPaymentAvailable: boolean;
  texts: CheckoutTexts;
  actions: CheckoutActions;
}) {
  const [isEditing, setIsEditing] = useState<boolean>(false);

  if (isEditing || savedEmail === null) return <ContactForm initial={initial} texts={texts} submitContact={actions.submitContact} onSubmitted={() => setIsEditing(false)} />;
  if (!isVerified) return <CodeForm key={savedEmail} email={savedEmail} actions={actions} onEdit={() => setIsEditing(true)} />;
  return (
    <div className="appear space-y-4">
      <h2 className="text-2xl font-semibold">Adresse confirmée</h2>
      <p>
        {initial.name}, <span className="break-all">{savedEmail}</span>, {initial.phone}
      </p>
      <button type="button" className={LINK_STYLE} onClick={() => setIsEditing(true)}>Modifier mes coordonnées</button>
      <PaymentForm priceCents={priceCents} isAvailable={isPaymentAvailable} help={texts.paymentHelp} pay={actions.pay} />
    </div>
  );
}
