import { CODE_MINUTES } from "../auth/login-codes.ts";
import { FARM } from "../farm.ts";
import { MAIL_BAND } from "./band.ts";
import type { Mail } from "./mailer.ts";

/**
 * Write the email that contains a login code.
 *
 * Args :
 * to (string): recipient.
 * code (string): 6-digit code.
 * isForAdmin (boolean): true for the admin panel, whose code only leaves after the right password.
 *
 * Return :
 * The email (Mail)
 */
export function buildLoginCodeMail(to: string, code: string, isForAdmin: boolean = false): Mail {
  const intro: string = isForAdmin
    ? "Voici votre code pour ouvrir l'administration :"
    : "Voici votre code pour confirmer votre adresse :";
  const validity: string = `Il est valable ${CODE_MINUTES} minutes. Ne le transmettez à personne.`;
  const ignore: string = isForAdmin
    ? "Si vous n'avez rien demandé, quelqu'un connaît votre mot de passe : changez-le sans attendre."
    : "Si vous n'avez rien demandé, ignorez ce message.";
  const signature: string = `${FARM.name}, ${FARM.phone}`;
  return {
    to,
    subject: `${code} est votre code - ${FARM.name}`,
    text: [intro, code, validity, ignore, signature].join("\n\n"),
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#000">${MAIL_BAND}
  <p>${intro}</p>
  <p style="font-size:32px;font-weight:bold;letter-spacing:6px;background:#e8f4d4;padding:16px;text-align:center">${code}</p>
  <p>${validity}</p>
  <p>${ignore}</p>
  <p style="color:#503d42">${signature}</p>
</div>`,
  };
}
