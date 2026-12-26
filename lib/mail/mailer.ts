import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

export type Mail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  attachments?: { filename: string; content: string; contentType: string }[];
};

let transporter: Transporter | undefined;

/**
 * Get the connection settings of the mail server, read on first use.
 *
 * Return :
 * The mail transporter (Transporter)
 */
function getTransporter(): Transporter {
  if (!transporter) {
    const host: string | undefined = process.env.SMTP_HOST;
    if (!host || !process.env.MAIL_FROM) throw new Error("SMTP_HOST and MAIL_FROM must be set");
    const port: number = Number(process.env.SMTP_PORT ?? 587);
    const user: string | undefined = process.env.SMTP_USER;
    transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      // Never send credentials without encryption
      requireTLS: Boolean(user) && port !== 465,
      auth: user ? { user, pass: process.env.SMTP_PASSWORD } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transporter;
}

/**
 * Send an email.
 *
 * Args :
 * mail (Mail): recipient and content.
 *
 * Return :
 * Nothing, or an error when the server refuses it (Promise<void>)
 */
export async function sendMail(mail: Mail): Promise<void> {
  await getTransporter().sendMail({ from: { name: "Ferme Les Biolles", address: process.env.MAIL_FROM ?? "" }, ...mail });
}
