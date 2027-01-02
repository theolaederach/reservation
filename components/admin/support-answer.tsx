"use client";

import { useState, useTransition } from "react";
import { answerSupport } from "@/app/admin/school-actions";
import type { ActionResult } from "@/lib/admin/forms";
import type { SupportStatus } from "@/lib/school/rates";

type Answer = { label: string; isAccepted: boolean; confirmation?: string; isMain?: boolean };

// What the farm can still answer in each state
const ANSWERS: Record<SupportStatus, Answer[]> = {
  requested: [
    { label: "Accepter le soutien", isAccepted: true, isMain: true },
    { label: "Refuser", isAccepted: false, confirmation: "Refuser le soutien et envoyer la facture au prix habituel ?" },
  ],
  accepted: [
    { label: "Retirer le soutien", isAccepted: false, confirmation: "Retirer le soutien et envoyer une nouvelle facture au prix habituel ?" },
  ],
  refused: [{ label: "Accepter finalement le soutien", isAccepted: true }],
};

/**
 * Buttons that accept or refuse the support of a school.
 *
 * It stays on the page in every state, so the result remains visible although an answer changes the buttons.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * status (SupportStatus): current answer of the farm.
 * canDecide (boolean): false once the answer can no longer change.
 *
 * Return :
 * The buttons and the last result (JSX.Element)
 */
export function SupportAnswer({ publicId, status, canDecide }: { publicId: string; status: SupportStatus; canDecide: boolean }) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [isPending, startTransition] = useTransition();

  const send = ({ isAccepted, confirmation }: Answer): void => {
    if (confirmation && !window.confirm(confirmation)) return;
    startTransition(async () => setResult(await answerSupport(publicId, isAccepted)));
  };

  if (!canDecide && !result) return null;
  return (
    <div className="space-y-4">
      {result && (
        <p role={result.isOk ? "status" : "alert"} className={`appear rounded-md p-3 ${result.isOk ? "bg-meadow-light" : "border border-red-800 bg-red-50 text-red-900"}`}>
          {result.message}
        </p>
      )}
      {canDecide && (
        <div className="flex flex-wrap items-center gap-4">
          {ANSWERS[status].map((answer) => (
            <button
              key={answer.label}
              type="button"
              disabled={isPending}
              onClick={() => send(answer)}
              className={`pressable rounded-md disabled:opacity-60 ${answer.isMain
                ? "bg-bark px-6 py-2.5 text-white hover:bg-bark-dark"
                : "border border-bark px-4 py-2 text-sm text-bark hover:bg-bark hover:text-white"}`}
            >
              {isPending ? "Un instant…" : answer.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
