"use client";

import { useState, useTransition } from "react";
import type { FormEvent } from "react";
import { askLoginCode, signInWithCode } from "@/app/mes-reservations/actions";
import type { LoginState } from "@/app/mes-reservations/actions";

const INPUT_STYLE = "mt-1 w-full rounded-md border border-bark bg-white px-3 py-2.5";

/**
 * Login in two steps: address, then code received by email.
 *
 * Args :
 * next (string | null): reservation or voucher to open after the login.
 * isForNewsletter (boolean): true to accept new addresses and open the newsletter page after the login.
 *
 * Return :
 * The form (JSX.Element)
 */
export function LoginForm({ next, isForNewsletter = false }: { next: string | null; isForNewsletter?: boolean }) {
  const [state, setState] = useState<LoginState>({ email: "", message: "", isError: false });
  const [isPending, startTransition] = useTransition();
  const hasEmail: boolean = state.email !== "";

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const value: string = String(new FormData(event.currentTarget).get(hasEmail ? "code" : "email") ?? "");
    startTransition(async () => {
      setState(hasEmail ? await signInWithCode(state.email, value, next, isForNewsletter) : await askLoginCode(value, isForNewsletter));
    });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {hasEmail ? (
        <label key="code" className="block font-bold">
          Code reçu à <span className="break-all">{state.email}</span>
          <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus className={`${INPUT_STYLE} text-center text-2xl tracking-[0.4em]`} />
        </label>
      ) : (
        <label key="email" className="block font-bold">
          {isForNewsletter ? "Adresse courriel" : "Adresse courriel de la réservation ou du bon"}
          <input name="email" type="email" autoComplete="email" maxLength={254} className={`${INPUT_STYLE} font-normal`} />
        </label>
      )}
      <p role="status" className={state.isError ? "text-red-900" : ""}>{state.message}</p>
      <button type="submit" disabled={isPending} className="w-full pressable rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark disabled:opacity-40">
        {isPending ? "Un instant…" : hasEmail ? "Se connecter" : "Recevoir un code"}
      </button>
      {hasEmail && (
        <div className="flex flex-wrap justify-between gap-3 text-bark">
          <button type="button" disabled={isPending} className="underline" onClick={() => startTransition(async () => setState(await askLoginCode(state.email, isForNewsletter)))}>
            Renvoyer un code (après une minute)
          </button>
          <button type="button" className="underline" onClick={() => setState({ email: "", message: "", isError: false })}>Changer d&apos;adresse</button>
        </div>
      )}
    </form>
  );
}
