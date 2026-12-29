"use client";

import { useState, useTransition } from "react";
import type { FormEvent } from "react";
import { enterVoucher } from "@/app/bons/actions";

/**
 * Field for a voucher code. An activity voucher then opens its activity.
 *
 * Args :
 * initialCode (string): code already known, or an empty text.
 * onAccepted (function): called when the voucher can be used.
 *
 * Return :
 * The form (JSX.Element)
 */
export function VoucherCodeForm({ initialCode, onAccepted }: { initialCode: string; onAccepted: () => void }) {
  const [message, setMessage] = useState<string>("");
  const [isPending, startTransition] = useTransition();

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    // Keeps the typed code after an error, so it can be corrected
    event.preventDefault();
    const code: string = String(new FormData(event.currentTarget).get("code") ?? "");
    startTransition(async () => {
      const refusal: string = await enterVoucher(code);
      setMessage(refusal);
      if (!refusal) onAccepted();
    });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <label className="block font-bold">
        Code du bon
        <input
          name="code"
          defaultValue={initialCode}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          placeholder="XXXX-XXXX-XXXX"
          className="mt-1 w-full rounded-md border border-bark bg-white px-3 py-2.5 font-mono text-lg uppercase tracking-wider"
        />
      </label>
      {message && <p role="alert" className="rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{message}</p>}
      <button type="submit" disabled={isPending} className="pressable w-full rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark disabled:opacity-40">
        {isPending ? "Vérification…" : "Utiliser ce bon"}
      </button>
    </form>
  );
}
