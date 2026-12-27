"use client";

import { useState } from "react";
import { buildMailto, MAILTO_SAFE_LENGTH, uniqueEmails } from "@/lib/mail/mailto";

export type Recipient = { publicId: string; email: string; label: string };

/**
 * Prepared email for the customers of a cancelled period, opened in the mail app of the device.
 *
 * Args :
 * to (string): visible recipient, the farm itself.
 * recipients (Recipient[]): customers who must choose another date.
 * subject (string): subject of the email.
 * body (string): text of the email.
 *
 * Return :
 * The list of recipients and the buttons (JSX.Element)
 */
export function CancellationMail({ to, recipients, subject, body }: {
  to: string; recipients: Recipient[]; subject: string; body: string;
}) {
  // Keep the unticked ones, so customers added by a later cancellation are ticked
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [message, setMessage] = useState<string>("");
  const emails: string[] = uniqueEmails(
    recipients.filter(({ publicId }) => !excludedIds.includes(publicId)).map(({ email }) => email),
  );
  const link: string = buildMailto({ to, bcc: emails, subject, body });
  const buttonStyle: string = "pressable rounded-md border border-bark px-4 py-2 text-sm text-bark hover:bg-bark hover:text-white disabled:opacity-60";

  const toggle = (publicId: string): void =>
    setExcludedIds((ids) => (ids.includes(publicId) ? ids.filter((id) => id !== publicId) : [...ids, publicId]));

  const copy = async (text: string, success: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(success);
    } catch (error) {
      console.error("Clipboard refused", error);
      setMessage("La copie a été refusée par le navigateur. Sélectionnez le texte ci-dessous à la main.");
    }
  };

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {recipients.map(({ publicId, email, label }) => (
          <li key={publicId}>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={!excludedIds.includes(publicId)} onChange={() => toggle(publicId)} className="mt-0.5 size-4 accent-bark" />
              <span className="min-w-0 break-words">{label}, {email}</span>
            </label>
          </li>
        ))}
      </ul>
      {link.length > MAILTO_SAFE_LENGTH && (
        <p className="rounded-md border border-red-800 bg-red-50 p-3 text-sm text-red-900">
          Ce mail est long : certaines apps peuvent le couper. Vérifiez les destinataires et le texte, ou utilisez les boutons de copie.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {emails.length > 0 && (
          <a href={link} className="pressable rounded-md bg-bark px-6 py-2.5 text-white hover:bg-bark-dark">
            Ouvrir le mail ({emails.length})
          </a>
        )}
        <button type="button" disabled={emails.length === 0} className={buttonStyle} onClick={() => copy(emails.join(", "), "Adresses copiées. Collez-les dans le champ Cci.")}>
          Copier les adresses
        </button>
        <button type="button" className={buttonStyle} onClick={() => copy(`${subject}\n\n${body}`, "Message copié.")}>
          Copier le message
        </button>
      </div>
      <p role="status" className="text-sm">{message}</p>
      <details>
        <summary className="cursor-pointer text-sm font-bold underline">Voir le message</summary>
        <div className="mt-3 rounded-md bg-meadow-light p-4 text-sm">
          <p className="break-words">Cci : {emails.join(", ")}</p>
          <p className="mt-2 font-bold">{subject}</p>
          <p className="mt-2 whitespace-pre-line break-words">{body}</p>
        </div>
      </details>
    </div>
  );
}
