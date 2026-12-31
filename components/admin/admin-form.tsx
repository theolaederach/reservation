"use client";

import { useState, useTransition } from "react";
import type { FormEvent, ReactNode } from "react";
import type { ActionResult } from "@/lib/admin/forms";
import { openFreshPage } from "@/lib/open-fresh-page";

/**
 * Form of the panel: keeps the typed values after an error and can ask for confirmation.
 *
 * Args :
 * action (function): server action that receives the form.
 * submitLabel (string): text of the button.
 * confirmation (string | undefined): question asked before sending.
 * isDiscreet (boolean): true for a light button.
 * keepsValues (boolean): true to keep the fields after a success, when they show the saved content.
 * nextPath (string | undefined): page to load again from the server after a success.
 * children (ReactNode): fields of the form.
 *
 * Return :
 * The form (JSX.Element)
 */
export function AdminForm({
  action,
  submitLabel,
  confirmation,
  isDiscreet = false,
  keepsValues = false,
  nextPath,
  children,
}: {
  action: (form: FormData) => Promise<ActionResult>;
  submitLabel: string;
  confirmation?: string;
  isDiscreet?: boolean;
  keepsValues?: boolean;
  nextPath?: string;
  children?: ReactNode;
}) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [isPending, startTransition] = useTransition();

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    // The action prop of a form would erase the fields, even after an error
    event.preventDefault();
    const form: HTMLFormElement = event.currentTarget;
    if (confirmation && !window.confirm(confirmation)) return;
    startTransition(async () => {
      const answer: ActionResult = await action(new FormData(form));
      setResult(answer);
      if (answer?.isOk && !keepsValues) form.reset();
      if (answer?.isOk && nextPath) openFreshPage(nextPath);
    });
  };

  const buttonStyle: string = isDiscreet
    ? "border border-bark px-4 py-2 text-sm text-bark hover:bg-bark hover:text-white"
    : "bg-bark px-6 py-2.5 text-white hover:bg-bark-dark";
  const resultStyle: string = result?.isOk ? "bg-meadow-light" : "border border-red-800 bg-red-50 text-red-900";
  return (
    <form onSubmit={submit} className="space-y-4">
      {children}
      {result && <p role={result.isOk ? "status" : "alert"} className={`appear rounded-md p-3 ${resultStyle}`}>{result.message}</p>}
      <button type="submit" disabled={isPending} className={`pressable rounded-md disabled:opacity-60 ${buttonStyle}`}>
        {isPending ? "Un instant…" : submitLabel}
      </button>
    </form>
  );
}
