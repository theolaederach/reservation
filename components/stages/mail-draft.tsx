"use client";

import { useState } from "react";
import { buildMailto, MAILTO_SAFE_LENGTH } from "@/lib/mail/mailto";

/**
 * Prepared email for a candidate, opened in the mail app of the device.
 *
 * Args :
 * label (string): text of the button.
 * to (string): address of the candidate.
 * subject (string): subject of the email.
 * body (string): text of the email.
 *
 * Return :
 * The buttons and the text (JSX.Element)
 */
export function MailDraft({ label, to, subject, body }: { label: string; to: string; subject: string; body: string }) {
  const [message, setMessage] = useState<string>("");
  const link: string = buildMailto({ to, bcc: [], subject, body });

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      setMessage("Message copié.");
    } catch (error) {
      console.error("Clipboard refused", error);
      setMessage("La copie a été refusée par le navigateur. Sélectionnez le texte à la main.");
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-3">
        <a href={link} className="pressable inline-flex min-h-11 items-center rounded-md bg-bark px-5 py-2 text-white hover:bg-bark-dark">{label}</a>
        <button type="button" onClick={copy} className="pressable min-h-11 rounded-md border border-bark px-4 py-2 text-sm text-bark hover:bg-bark hover:text-white">Copier le message</button>
      </div>
      {link.length > MAILTO_SAFE_LENGTH && (
        <p className="text-sm">Ce mail est long : certaines apps peuvent le couper. Vérifiez le texte, ou utilisez le bouton de copie.</p>
      )}
      <p role="status" className="text-sm">{message}</p>
      <details>
        <summary className="cursor-pointer text-sm font-bold underline">Voir le message</summary>
        <div className="mt-2 rounded-md bg-meadow-light p-4 text-sm">
          <p className="font-bold">{subject}</p>
          <p className="mt-2 whitespace-pre-line break-words">{body}</p>
        </div>
      </details>
    </div>
  );
}
