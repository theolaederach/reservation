import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { FARM } from "../farm.ts";
import { logger } from "../logger.ts";

export type Mail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  headers?: Record<string, string>;
  // A cid lets the HTML of the email show the file as an image
  attachments?: { filename: string; content: string | Buffer; contentType: string; cid?: string }[];
};

export type MailConfig = {
  host: string;
  port: number;
  from: string;
  auth?: { user: string; pass: string };
  isFake: boolean;
};

let connection: { transporter: Transporter; from: string } | undefined;

/**
 * Choose the mail server: the one from the environment, or the local fake one (Mailpit).
 *
 * Args :
 * env (object): environment variables.
 *
 * Return :
 * The connection settings, or an error when they are incomplete (MailConfig)
 */
export function readMailConfig(env: Record<string, string | undefined>): MailConfig {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASSWORD: pass, MAIL_FROM: from } = env;
  if (!host) {
    // Real credentials without a host are a mistake, not a wish to use the fake server
    if (user || pass) throw new Error("SMTP_HOST must be set with SMTP_USER and SMTP_PASSWORD");
    return { host: "127.0.0.1", port: 1025, from: from || "noreply@fermelesbiolles.ch", isFake: true };
  }
  if (!from) throw new Error("MAIL_FROM must be set with SMTP_HOST");
  if (Boolean(user) !== Boolean(pass)) throw new Error("SMTP_USER and SMTP_PASSWORD must be set together");
  const port: number = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error("SMTP_PORT is not a valid port");
  return { host, port, from, auth: user && pass ? { user, pass } : undefined, isFake: false };
}

/**
 * Get the connection to the mail server, created on first use.
 *
 * Return :
 * The mail transporter and the sender address (object)
 */
function getConnection(): { transporter: Transporter; from: string } {
  if (!connection) {
    const { host, port, from, auth, isFake }: MailConfig = readMailConfig(process.env);
    if (isFake) logger.warn("SMTP_HOST is not set, emails go to the local fake server", { host, port });
    const transporter: Transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      // Never send credentials without encryption
      requireTLS: Boolean(auth) && port !== 465,
      auth,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    connection = { transporter, from };
  }
  return connection;
}

/**
 * Tell whether an email failed because its address does not exist or accepts no emails.
 *
 * Args :
 * error (unknown): error thrown by sendMail.
 *
 * Return :
 * False for any other problem, such as a server that is down (boolean)
 */
export function isAddressRefused(error: unknown): boolean {
  const { code, response } = (error ?? {}) as { code?: unknown; response?: unknown };
  // The codes 5.1.x are about the address. Others, such as 5.7.x, are about the sender or its limits
  return code === "EENVELOPE" && typeof response === "string" && /^5\d\d[ -]5\.1\.\d/.test(response);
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
  const { transporter, from } = getConnection();
  // Nobody reads the sender address, so answers go to the farm unless the email names someone else
  await transporter.sendMail({ from: { name: "Ferme Les Biolles", address: from }, ...mail, replyTo: mail.replyTo || FARM.email });
}
