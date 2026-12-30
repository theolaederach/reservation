import { appUrl } from "../app-url.ts";
import { FARM } from "../farm.ts";
import type { NewsletterContent } from "../newsletter/newsletters.ts";
import { unsubscribeQuery } from "../newsletter/subscription.ts";
import { MAIL_BAND } from "./band.ts";
import type { Mail } from "./mailer.ts";
import { escapeHtml } from "./reservation.ts";

/**
 * Write a newsletter for one subscriber.
 *
 * Args :
 * newsletter (object): texts, button and photo.
 * to (string): recipient.
 * userId (number | null): subscriber who can unsubscribe, null for a preview or a test.
 *
 * Return :
 * The email (Mail)
 */
export function buildNewsletterMail(
  newsletter: NewsletterContent & { photoId: string | null }, to: string, userId: number | null,
): Mail {
  const { subject, body, buttonLabel, buttonUrl, photoId } = newsletter;
  const query: string | null = userId === null ? null : unsubscribeQuery(userId);
  const unsubscribeUrl: string = appUrl(query ? `/newsletter/desinscription?${query}` : "/newsletter");
  const paragraphs: string[] = body.split(/\n{2,}/).map((text) => text.trim()).filter(Boolean);
  const signature: string = `${FARM.name}, ${FARM.street}, ${FARM.cityLabel}`;
  const reason: string = "Vous recevez ce message car cette adresse est inscrite à la newsletter de la ferme.";

  const photo: string = photoId
    ? `<p><img src="${escapeHtml(appUrl(`/newsletter/photo/${photoId}`))}" alt="" width="560" style="display:block;width:100%;height:auto;border-radius:6px"></p>`
    : "";
  const button: string = buttonLabel && buttonUrl
    ? `<p><a href="${escapeHtml(buttonUrl)}" style="display:inline-block;background:#503d42;color:#fff;padding:12px 20px;border-radius:6px">${escapeHtml(buttonLabel)}</a></p>`
    : "";
  return {
    to,
    subject,
    replyTo: FARM.email,
    text: [
      ...paragraphs, ...(buttonLabel && buttonUrl ? [`${buttonLabel} : ${buttonUrl}`] : []), signature, `${reason}\nSe désinscrire : ${unsubscribeUrl}`,
    ].join("\n\n"),
    html:
      `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#000">${MAIL_BAND}${photo}` +
      `${paragraphs.map((text) => `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>`).join("")}${button}` +
      `<p style="margin-top:32px;font-size:13px;color:#503d42">${escapeHtml(signature)}<br>${escapeHtml(reason)} ` +
      `<a href="${escapeHtml(unsubscribeUrl)}" style="color:#503d42">Se désinscrire</a></p></div>`,
    // Shows the unsubscribe button of the mail apps, which send a POST request to this address
    ...(query && {
      headers: {
        "List-Unsubscribe": `<${appUrl(`/newsletter/desinscription/un-clic?${query}`)}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    }),
  };
}
