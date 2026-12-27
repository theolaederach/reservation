// Some mail apps, mostly on Windows, cut or refuse longer links
export const MAILTO_SAFE_LENGTH = 1900;

export type Draft = { to: string; bcc: string[]; subject: string; body: string };

/**
 * Remove empty and repeated addresses.
 *
 * Args :
 * emails (string[]): addresses, with repetitions when a customer booked twice.
 *
 * Return :
 * Each address once, in the same order (string[])
 */
export function uniqueEmails(emails: string[]): string[] {
  return [...new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean))];
}

/**
 * Write the link that opens a prepared email in the mail app of the device.
 *
 * Args :
 * draft (Draft): recipients and content. The bcc addresses stay hidden from each other.
 *
 * Return :
 * The mailto link (string)
 */
export function buildMailto({ to, bcc, subject, body }: Draft): string {
  const hidden: string[] = uniqueEmails(bcc);
  const fields: string[] = [
    // Addresses are encoded one by one: the comma between them must stay readable
    ...(hidden.length > 0 ? [`bcc=${hidden.map(encodeURIComponent).join(",")}`] : []),
    `subject=${encodeURIComponent(subject)}`,
    // The mailto format asks for CRLF line breaks
    `body=${encodeURIComponent(body.replace(/\r\n?|\n/g, "\r\n"))}`,
  ];
  return `mailto:${encodeURIComponent(to)}?${fields.join("&")}`;
}
