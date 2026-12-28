"use client";

import { useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { VoucherCodeForm } from "@/components/voucher-code-form";

/**
 * Follow the part of the address after "#".
 *
 * Args :
 * onChange (function): called after each change.
 *
 * Return :
 * The function that stops following it (function)
 */
function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/**
 * Read the code given by the QR code of a printed voucher.
 *
 * Return :
 * The code, or an empty text (string)
 */
function readScannedCode(): string {
  return window.location.hash.match(/^#code=([a-z0-9-]{1,20})$/i)?.[1].toUpperCase() ?? "";
}

/**
 * Show the voucher already entered, or the form. A scanned voucher takes the place of another one.
 *
 * Args :
 * currentCode (string | null): code of the voucher already entered.
 * children (ReactNode): description of that voucher.
 *
 * Return :
 * The voucher or the form (JSX.Element)
 */
export function VoucherEntry({ currentCode, children }: { currentCode: string | null; children: ReactNode }) {
  // The server never receives this part of the address, so it starts empty
  const scannedCode: string = useSyncExternalStore(subscribeToHash, readScannedCode, () => "");
  const [handledCode, setHandledCode] = useState<string>("");
  const newCode: string = scannedCode === handledCode ? "" : scannedCode;

  if (currentCode && (!newCode || newCode === currentCode)) return children;
  return (
    <div className="mt-4 space-y-4">
      <p>
        {newCode ? "Votre code est déjà rempli. Vérifiez-le, puis continuez" : "Saisissez votre code"} : l&apos;activité, le groupe et la durée
        se remplissent tout seuls. Il ne reste plus qu&apos;à choisir une date.
      </p>
      <VoucherCodeForm key={newCode} initialCode={newCode} onAccepted={() => setHandledCode(scannedCode)} />
    </div>
  );
}
