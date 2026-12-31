"use client";

import { useState, useTransition } from "react";
import type { FormEvent } from "react";
import { askAdminCode, signInAdmin } from "@/app/admin/actions";
import type { AdminLoginState } from "@/app/admin/actions";
import { Checkbox, Field, INPUT_STYLE } from "@/components/admin/fields";
import { openFreshPage } from "@/lib/open-fresh-page";

type Typed = { email: string; password: string; isRemembered: boolean };

/**
 * Login of the panel in two steps: address and password, then the code received by email.
 *
 * Return :
 * The form (JSX.Element)
 */
export function AdminLoginForm() {
  const [state, setState] = useState<AdminLoginState>({ step: "credentials", message: "", isError: false });
  // The server checks the password again with the code, so it stays in memory until then
  const [typed, setTyped] = useState<Typed>({ email: "", password: "", isRemembered: false });
  const [isPending, startTransition] = useTransition();
  const isDone: boolean = state.step === "done";
  // The code stays on screen while the panel loads
  const isCodeStep: boolean = state.step === "code" || isDone;

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (isCodeStep) {
      startTransition(async () => {
        const answer: AdminLoginState = await signInAdmin(typed, String(form.get("code") ?? ""), typed.isRemembered);
        setState(answer);
        if (answer.step === "done") openFreshPage("/admin");
      });
      return;
    }
    const next: Typed = {
      email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), isRemembered: form.has("isRemembered"),
    };
    setTyped(next);
    startTransition(async () => setState(await askAdminCode(next)));
  };

  const goBack = (): void => {
    setTyped({ ...typed, password: "" });
    setState({ step: "credentials", message: "", isError: false });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {isCodeStep ? (
        <label key="code" className="block text-sm font-bold">
          Code reçu à <span className="break-all">{typed.email}</span>
          <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus className={`${INPUT_STYLE} text-center text-2xl tracking-[0.4em]`} />
        </label>
      ) : (
        <div key="credentials" className="space-y-4">
          <Field label="Courriel" name="email" type="email" autoComplete="username" defaultValue={typed.email} required maxLength={254} />
          <Field label="Mot de passe" name="password" type="password" autoComplete="current-password" required maxLength={200} />
          <Checkbox name="isRemembered" isChecked={typed.isRemembered}>
            Rester connecté 7 jours. Sinon, la session se termine à la fermeture du navigateur, ou après 12 heures.
          </Checkbox>
        </div>
      )}
      {state.message && (
        <p role={state.isError ? "alert" : "status"} className={`rounded-md p-3 ${state.isError ? "border border-red-800 bg-red-50 text-red-900" : "bg-meadow-light"}`}>
          {state.message}
        </p>
      )}
      <button type="submit" disabled={isPending || isDone} className="pressable rounded-md bg-bark px-6 py-2.5 text-white hover:bg-bark-dark disabled:opacity-60">
        {isPending || isDone ? "Un instant…" : isCodeStep ? "Se connecter" : "Recevoir un code"}
      </button>
      {isCodeStep && !isDone && (
        <div className="flex flex-wrap justify-between gap-3 text-sm text-bark">
          <button type="button" disabled={isPending} className="underline" onClick={() => startTransition(async () => {
            const answer: AdminLoginState = await askAdminCode(typed);
            // A refusal leaves the code field in place, since the previous code may still work
            setState({ ...answer, step: "code" });
          })}>
            Renvoyer un code (après une minute)
          </button>
          <button type="button" disabled={isPending} className="underline" onClick={goBack}>Retour</button>
        </div>
      )}
    </form>
  );
}
