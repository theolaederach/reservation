"use client";

import { useState, useTransition } from "react";
import { changeStatus } from "@/app/admin/stages/actions";
import type { StatusResult } from "@/app/admin/stages/actions";
import type { Status } from "@/lib/stages/applications";

const CHOICES: { status: Status; label: string; question: string }[] = [
  { status: "accepted", label: "Accepter", question: "Accepter cette candidature ? La période devient indisponible sur le site." },
  { status: "rejected", label: "Refuser", question: "Refuser cette candidature ?" },
  { status: "pending", label: "Remettre en attente", question: "Remettre cette candidature en attente ?" },
];

/**
 * Buttons that change the status of an application.
 *
 * Args :
 * id (number): identifier of the application.
 * current (Status): present status, which has no button.
 *
 * Return :
 * The buttons and the result (JSX.Element)
 */
export function StatusForm({ id, current }: { id: number; current: Status }) {
  const [result, setResult] = useState<StatusResult | null>(null);
  const [isPending, startTransition] = useTransition();

  const change = (status: Status, isConflictAccepted: boolean): void =>
    startTransition(async () => setResult(await changeStatus(id, status, isConflictAccepted)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        {CHOICES.filter(({ status }) => status !== current).map(({ status, label, question }) => (
          <button
            key={status}
            type="button"
            disabled={isPending}
            onClick={() => window.confirm(question) && change(status, false)}
            className={`pressable min-h-11 rounded-md px-5 py-2 disabled:opacity-60 ${status === "accepted" ? "bg-bark text-white hover:bg-bark-dark" : "border border-bark text-bark hover:bg-bark hover:text-white"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {result && (
        <div role={result.isOk ? "status" : "alert"} className={`rounded-md p-3 ${result.isOk ? "bg-meadow-light" : "border border-red-800 bg-red-50 text-red-900"}`}>
          <p>{result.message}</p>
          {result.conflicts.length > 0 && (
            <>
              <ul className="my-2 list-disc pl-5">
                {result.conflicts.map((conflict) => <li key={conflict}>{conflict}</li>)}
              </ul>
              <button type="button" disabled={isPending} onClick={() => change("accepted", true)} className="pressable min-h-11 rounded-md bg-red-800 px-5 py-2 text-white hover:bg-red-900 disabled:opacity-60">
                Accepter malgré tout
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
