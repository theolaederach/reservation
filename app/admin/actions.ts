"use server";

import type { RowDataPacket } from "mysql2/promise";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import {
  addBlock, addClosure, countReservations, removeEntry, saveSpecialPeriod,
} from "@/lib/admin/calendar";
import type { EntryKind } from "@/lib/admin/calendar";
import { AdminError, parseSignedAmount, readAmount, readCount, readLimitedText, readText, readTime, readWeek } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import {
  cancelReservation, changeActivity, correctGroup, createByAdmin, getPayment, markPaidOnSite, moveByAdmin, postponeByFarm, refundPayment,
} from "@/lib/admin/reservations";
import type { Payment } from "@/lib/admin/reservations";
import { clearAdminToken, readAdminToken, requireAdmin, writeAdminToken } from "@/lib/admin-session";
import { checkAdminCredentials, openAdminSession } from "@/lib/auth/admin";
import type { Credentials, CredentialsError, LoginResult } from "@/lib/auth/admin";
import { requestLoginCode } from "@/lib/auth/login-codes";
import type { CodeRequestResult } from "@/lib/auth/login-codes";
import { deleteSession } from "@/lib/auth/sessions";
import { findBan } from "@/lib/bans";
import type { Ban } from "@/lib/bans";
import { getSettings } from "@/lib/booking/calendar";
import { normaliseContact, validateContact } from "@/lib/booking/contact";
import type { ContactFields } from "@/lib/booking/contact";
import { BookingError } from "@/lib/booking/errors";
import { isInvoiced, validateGroup } from "@/lib/booking/groups";
import type { Audience, GroupDetails } from "@/lib/booking/groups";
import type { BookingErrorCode } from "@/lib/booking/errors";
import { getReservation } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { farmToday, isValidDate } from "@/lib/booking/time";
import { readGroup } from "@/lib/checkout";
import { getVisitorHash } from "@/lib/current-visitor";
import { getPool, withTransaction } from "@/lib/db/pool";
import { refreshCalendarLater, syncFarmCalendar } from "@/lib/farm-calendar/refresh";
import type { FarmSync } from "@/lib/farm-calendar/refresh";
import { formatPrice } from "@/lib/format";
import { cancelInvoice, getInvoice } from "@/lib/invoices/invoices";
import type { Invoice, InvoiceLine } from "@/lib/invoices/invoices";
import { prepareGroupConfirmation, prepareInvoiceMail } from "@/lib/invoices/mails";
import { buildInvoicePdf } from "@/lib/invoices/pdf";
import { logger } from "@/lib/logger";
import { attachInvoice } from "@/lib/mail/invoice";
import { buildLoginCodeMail } from "@/lib/mail/login-code";
import { sendMail } from "@/lib/mail/mailer";
import type { Mail } from "@/lib/mail/mailer";
import { sendOnce } from "@/lib/mail/send-once";
import { attachInvitation } from "@/lib/invitations/mail";
import { buildChangeMail, buildConfirmationMail } from "@/lib/mail/reservation";
import type { ChangeNotice } from "@/lib/mail/reservation";
import { mollie } from "@/lib/payments/mollie";
import { deliverSheet, findOutdatedSheet, sendPreparation } from "@/lib/school/mails";
import type { SheetKind } from "@/lib/school/documents";
import { getSupport } from "@/lib/school/support";
import type { Support } from "@/lib/school/support";
import { attachTicket } from "@/lib/tickets/mail";

export type AdminLoginState = { step: "credentials" | "code" | "done"; message: string; isError: boolean };

const LOGIN_ERRORS: Record<CredentialsError | "wrong_code", string> = {
  wrong_credentials: "Adresse ou mot de passe incorrect.",
  wrong_code: "Ce code est faux ou n'est plus valable. Après 5 essais, demandez un nouveau code.",
  locked: "Trop d'essais. Attendez 15 minutes avant de recommencer.",
  visitor_limit: "Trop d'essais depuis votre connexion. Réessayez dans une heure.",
  not_configured: "Le compte principal n'est pas configuré. Définissez ADMIN_EMAIL sur le serveur.",
};
const ERRORS: Partial<Record<BookingErrorCode, string>> = {
  invalid_request: "Vérifiez la date, l'heure et le groupe. La date ne peut pas être passée.",
  slot_unavailable: "Une autre réservation, un blocage ou un samedi matin à la ferme occupe déjà cette plage.",
  slot_too_close: "Il manque la marge habituelle avec une autre réservation. Cochez la case pour l'accepter.",
  no_rate: "Aucun tarif ne correspond à ce groupe et à cette durée. Indiquez un prix.",
  no_session: "Ce jour n'est pas un samedi matin à la ferme. Ajoutez-le d'abord dans « Samedis matin ».",
  session_full: "Il ne reste pas assez de places ce samedi. Cochez la case pour accepter le dépassement.",
  family_too_large: "Ce groupe dépasse la limite de personnes payantes. Cochez la case pour accepter le dépassement et indiquez un prix.",
  invoice_unavailable: "La facture ne peut pas être créée. Indiquez l'IBAN dans les réglages et un prix supérieur à 0.",
  move_not_allowed: "L'état de cette réservation ne le permet plus. Rechargez la page.",
};
const SERVER_ERROR: ActionResult = { isOk: false, message: "Une erreur est survenue. Rechargez la page pour vérifier l'état actuel." };

const failure = (message: string): ActionResult => ({ isOk: false, message });

/**
 * Turn an error into a message for the admin.
 *
 * Args :
 * error (unknown): caught error.
 *
 * Return :
 * The result to display (ActionResult)
 */
function explain(error: unknown): ActionResult {
  if (error instanceof AdminError) return failure(error.message);
  const known: string | undefined = error instanceof BookingError ? ERRORS[error.code] : undefined;
  if (known) return failure(known);
  logger.error("Admin action failed", { error });
  return SERVER_ERROR;
}

/**
 * Send an email after a change. A failure never undoes the change.
 *
 * Args :
 * mail (Mail): email to send.
 * invoice (Invoice | null): invoice to attach.
 *
 * Return :
 * A sentence about the email, to add to the result (Promise<string>)
 */
async function notify(mail: Mail, invoice: Invoice | null = null): Promise<string> {
  if (!mail.to) return "Aucune adresse courriel : prévenez le client par téléphone.";
  try {
    await sendMail(invoice ? attachInvoice(mail, invoice, await buildInvoicePdf(invoice)) : mail);
    return "Le client est prévenu par courriel.";
  } catch (error) {
    logger.error("Customer could not be notified", { error });
    return "Attention : le courriel n'a pas pu être envoyé, prévenez le client.";
  }
}

/**
 * Tell the customer about a change of their reservation.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * notice (ChangeNotice): what changed.
 *
 * Return :
 * A sentence about the email (Promise<string>)
 */
async function notifyChange(publicId: string, notice: ChangeNotice): Promise<string> {
  const reservation: Reservation | null = await getReservation(getPool(), publicId);
  if (!reservation) return "";
  // Only these changes create a new invoice
  const changesInvoice: boolean = reservation.group !== null && ["moved", "group_changed"].includes(notice.kind);
  const invoice: Invoice | null = changesInvoice ? await getInvoice(getPool(), reservation.id) : null;
  const isPaid: boolean = invoice !== null && (await getPayment(getPool(), reservation.id))?.status === "paid";
  const mail: Mail = buildChangeMail(reservation, notice);
  const support: Support | null = changesInvoice && reservation.support ? await getSupport(getPool(), reservation.id) : null;
  const sheet: SheetKind | null = findOutdatedSheet(support, reservation, new Date());
  if (support && sheet) return notifyWithSheet(reservation, support, sheet, mail, isPaid ? null : invoice);
  // The former ticket shows the former date or activity
  const changesTicket: boolean = ["moved", "activity_changed"].includes(notice.kind);
  if (!changesTicket) return notify(mail, isPaid ? null : invoice);
  return notify(await attachInvitation(getPool(), await attachTicket(getPool(), mail, reservation), reservation, true), isPaid ? null : invoice);
}

/**
 * Tell a school about a change, with the sheet that this change corrects. A failure never undoes the change.
 *
 * Args :
 * reservation (Reservation): visit after the change.
 * support (Support): accepted support.
 * sheet (SheetKind): sheet to create again.
 * mail (Mail): email about the change.
 * invoice (Invoice | null): new invoice, null when it is paid.
 *
 * Return :
 * A sentence about the email (Promise<string>)
 */
async function notifyWithSheet(
  reservation: Reservation, support: Support, sheet: SheetKind, mail: Mail, invoice: Invoice | null,
): Promise<string> {
  try {
    const complete: Mail = invoice ? attachInvoice(mail, invoice, await buildInvoicePdf(invoice)) : mail;
    return (await deliverSheet(getPool(), reservation, support, sheet, complete, sendMail))
      ? "L'école reçoit la feuille corrigée par courriel."
      : "Aucune adresse courriel : imprimez la feuille corrigée et prévenez l'école.";
  } catch (error) {
    logger.error("Corrected sheet could not be sent", { error, publicId: reservation.publicId });
    return "Attention : le courriel n'a pas pu être envoyé. Prévenez l'école et renvoyez-lui la feuille.";
  }
}

/**
 * Find the voucher that a cancellation gave back.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The code, undefined when there is none or it stays used (Promise<string | undefined>)
 */
async function getReturnedCode(publicId: string): Promise<string | undefined> {
  const voucher = (await getReservation(getPool(), publicId))?.voucher;
  return voucher?.isReturned ? voucher.code : undefined;
}

/**
 * Read the address and the password sent by the login form.
 *
 * Args :
 * credentials (Credentials): values from the browser, so their types prove nothing.
 *
 * Return :
 * Two texts (Credentials)
 */
function readCredentials(credentials: Credentials): Credentials {
  return { email: String(credentials?.email ?? ""), password: String(credentials?.password ?? "") };
}

/**
 * Turn the refusal of a login step into a message.
 *
 * Args :
 * step (string): step to show.
 * error (string): reason of the refusal.
 *
 * Return :
 * The state of the form (AdminLoginState)
 */
function refuseLogin(step: AdminLoginState["step"], error: CredentialsError | "wrong_code"): AdminLoginState {
  if (error === "locked" || error === "visitor_limit") logger.warn("Admin login limited", { reason: error });
  if (error === "not_configured") logger.error("ADMIN_EMAIL is missing or is not a valid address");
  return { step, message: LOGIN_ERRORS[error], isError: true };
}

/**
 * First login step: check the address and the password, then send a code.
 *
 * Args :
 * typed (Credentials): address and password.
 *
 * Return :
 * The next step, or the reason of a refusal (Promise<AdminLoginState>)
 */
export async function askAdminCode(typed: Credentials): Promise<AdminLoginState> {
  try {
    const visitorHash: string | null = await getVisitorHash();
    const checked = await checkAdminCredentials(getPool(), readCredentials(typed), visitorHash);
    if ("error" in checked) return refuseLogin("credentials", checked.error);
    const { email } = checked.account;
    const result: CodeRequestResult = await requestLoginCode(
      getPool(), email, visitorHash, (code) => sendMail(buildLoginCodeMail(email, code, true)), new Date(), "admin",
    );
    if (result === "sent") {
      return { step: "code", message: "Un code vient de partir. Vérifiez aussi vos courriers indésirables.", isError: false };
    }
    if (result === "too_soon") {
      return { step: "code", message: "Un code est déjà parti il y a moins d'une minute. Utilisez-le, ou attendez pour en demander un autre.", isError: false };
    }
    return { step: "credentials", message: "Trop de codes demandés. Réessayez dans une heure.", isError: true };
  } catch (error) {
    logger.error("Admin login code could not be sent", { error });
    return { step: "credentials", message: "Le code n'a pas pu être envoyé. Réessayez dans quelques instants.", isError: true };
  }
}

/**
 * Second login step: open the panel with the code received by email.
 *
 * Args :
 * typed (Credentials): address and password of the first step, checked again.
 * typedCode (string): code typed by the admin.
 * isRemembered (boolean): true to stay signed in for 7 days.
 *
 * Return :
 * The reason of a refusal, or the "done" step that makes the form open the panel (Promise<AdminLoginState>)
 */
export async function signInAdmin(typed: Credentials, typedCode: string, isRemembered: boolean): Promise<AdminLoginState> {
  const code: string = String(typedCode).replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { step: "code", message: "Le code contient 6 chiffres.", isError: true };
  try {
    const result: LoginResult = await openAdminSession(
      getPool(), { ...readCredentials(typed), code }, isRemembered === true, await getVisitorHash(),
    );
    if ("error" in result) return refuseLogin(result.error === "wrong_code" ? "code" : "credentials", result.error);
    await writeAdminToken(result.token, isRemembered === true);
  } catch (error) {
    logger.error("Admin login failed", { error });
    return { step: "code", message: "Le code n'a pas pu être vérifié. Réessayez dans quelques instants.", isError: true };
  }
  return { step: "done", message: "Connexion réussie, le panneau s'ouvre.", isError: false };
}

/**
 * Close the admin session of this browser.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function signOutAdmin(): Promise<void> {
  const token: string | null = await readAdminToken();
  if (token) await deleteSession(getPool(), token);
  await clearAdminToken();
  redirect("/admin/connexion");
}

/**
 * Move a reservation to another date or time.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * form (FormData): new date and time.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function moveReservation(publicId: string, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  try {
    // A shared session has fixed times, so its form sends no start
    await moveByAdmin(
      getPool(), publicId, readText(form, "date"), readTime(form, "start"), form.has("allowClose"), new Date(), form.has("allowOverflow"),
    );
    refreshCalendarLater();
    const mail: string = await notifyChange(publicId, { kind: "moved", isByCustomer: false });
    refresh();
    return { isOk: true, message: `Réservation déplacée. ${mail}` };
  } catch (error) {
    return explain(error);
  }
}

/**
 * Change the activity of a reservation made with a voucher, for the same value.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * form (FormData): new activity with its duration, date and time.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function changeReservationActivity(publicId: string, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const startMinute: number = readTime(form, "start");
  // The choice is written as "activity-duration"
  const [activityId, durationMinutes] = (readText(form, "formula").match(/^(\d{1,9})-(\d{1,4})$/) ?? []).slice(1).map(Number);
  if (Number.isNaN(startMinute) || !activityId || !durationMinutes) return failure("Indiquez l'activité et l'heure.");
  try {
    await changeActivity(getPool(), publicId, {
      activityId, durationMinutes, date: readText(form, "date"), startMinute,
      allowClose: form.has("allowClose"), allowOverflow: form.has("allowOverflow"),
    });
    refreshCalendarLater();
    const mail: string = await notifyChange(publicId, { kind: "activity_changed" });
    refresh();
    return { isOk: true, message: `Activité modifiée. ${mail}` };
  } catch (error) {
    if (error instanceof BookingError && error.code === "no_rate") return failure("Cette activité n'a pas la même valeur que le bon.");
    return explain(error);
  }
}

/**
 * Cancel for the farm and ask the customer to agree on another date.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function postponeReservation(publicId: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    const until: string = await postponeByFarm(getPool(), publicId);
    refreshCalendarLater();
    const mail: string = await notifyChange(publicId, { kind: "postponed", until });
    refresh();
    return { isOk: true, message: `Le créneau est libéré et la réservation est à replacer. ${mail}` };
  } catch (error) {
    return explain(error);
  }
}

/**
 * Cancel a reservation for good, without a refund.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * form (FormData): tells whether the voucher can be used again and whether the invoice stays due.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function cancelByAdmin(publicId: string, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  try {
    if (!(await cancelReservation(getPool(), publicId, form.has("returnsVoucher"), form.has("keepsInvoice")))) throw new BookingError("move_not_allowed");
    refreshCalendarLater();
    const mail: string = await notifyChange(publicId, {
      kind: "cancelled", returnedCode: await getReturnedCode(publicId), keepsInvoice: form.has("keepsInvoice"),
    });
    refresh();
    return { isOk: true, message: `Réservation annulée. ${mail}` };
  } catch (error) {
    return explain(error);
  }
}

/**
 * Refund a payment, and cancel the reservation when asked.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * form (FormData): amount and cancellation choice.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function refundReservation(publicId: string, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  try {
    const reservation: Reservation | null = await getReservation(getPool(), publicId);
    const payment: Payment | null = reservation ? await getPayment(getPool(), reservation.id) : null;
    if (!payment) return failure("Cette réservation n'a pas de paiement.");
    const amountCents: number = readAmount(form, "amount");
    const result = await refundPayment(getPool(), mollie, payment, amountCents);
    if (result === "invalid_amount") return failure("Le montant dépasse ce qui peut encore être remboursé.");
    if (result === "refused") return failure("Mollie a refusé le remboursement. Vérifiez le solde et le paiement dans Mollie.");
    if (result === "unknown") {
      return failure("Mollie n'a pas répondu clairement. Vérifiez dans Mollie si le remboursement existe avant de réessayer.");
    }
    const isCancelled: boolean = form.has("cancel") && (await cancelReservation(getPool(), publicId, form.has("returnsVoucher")));
    refreshCalendarLater();
    const mail: string = await notifyChange(publicId, {
      kind: "refunded", amountCents, isOnline: payment.providerId !== null, isCancelled,
      returnedCode: await getReturnedCode(publicId),
    });
    refresh();
    return {
      isOk: true,
      message: `${formatPrice(amountCents)} ${payment.providerId ? "en cours de remboursement par Mollie" : "enregistrés comme remboursés"}.${isCancelled ? " Réservation annulée." : ""} ${mail}`,
    };
  } catch (error) {
    return explain(error);
  }
}

/**
 * Correct the number of people and the invoice of a school or a childcare group.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * form (FormData): number of people, optional price and extra lines.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function correctReservationGroup(publicId: string, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const children: number = readCount(form, "children");
  const adults: number = readCount(form, "adults");
  const basePriceCents: number | null = readText(form, "price") ? readAmount(form, "price") : null;
  if ([children, adults].some(Number.isNaN)) return failure("Indiquez le nombre d'enfants et d'accompagnants.");
  if (Number.isNaN(basePriceCents)) return failure("Indiquez un prix valable, par exemple 330 ou 82.50.");
  const amounts: string[] = form.getAll("lineAmount").map(String);
  const lines: InvoiceLine[] = form.getAll("lineLabel").map((label, index) => ({
    label: String(label).trim().slice(0, 120), amountCents: amounts[index]?.trim() ? parseSignedAmount(amounts[index]) : 0,
  })).filter((line) => line.label || line.amountCents !== 0);
  if (lines.length > 10) return failure("La facture accepte 10 lignes supplémentaires au maximum.");
  if (lines.some((line) => !line.label || !line.amountCents)) {
    return failure("Chaque ligne supplémentaire a besoin d'un libellé et d'un montant, par exemple 40 ou -120.");
  }
  try {
    await correctGroup(getPool(), publicId, { children, adults, basePriceCents, lines });
    refreshCalendarLater();
    const mail: string = await notifyChange(publicId, { kind: "group_changed" });
    refresh();
    return { isOk: true, message: `Réservation corrigée et nouvelle facture créée. ${mail}` };
  } catch (error) {
    return explain(error);
  }
}

/**
 * Send the current invoice again.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function resendInvoice(publicId: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    const reservation: Reservation | null = await getReservation(getPool(), publicId);
    const invoice: Invoice | null = reservation && await getInvoice(getPool(), reservation.id);
    if (!reservation || invoice?.status !== "issued") return failure("Cette réservation n'a pas de facture à envoyer.");
    if (!reservation.contact?.email) return failure("Cette réservation n'a pas d'adresse courriel. Ouvrez la facture pour l'imprimer.");
    await sendMail(await prepareInvoiceMail(reservation, invoice, false));
    return { isOk: true, message: `Facture envoyée à ${reservation.contact.email}.` };
  } catch (error) {
    logger.error("Invoice could not be sent", { error, publicId });
    return failure("La facture n'a pas pu être envoyée. Réessayez dans quelques instants.");
  }
}

/**
 * Give up the unpaid invoice of a cancelled reservation.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function dropInvoice(publicId: string): Promise<ActionResult> {
  await requireAdmin();
  try {
    const reservation: Reservation | null = await getReservation(getPool(), publicId);
    if (reservation?.status !== "cancelled") return failure("Annulez d'abord la réservation.");
    await withTransaction(getPool(), (connection) => cancelInvoice(connection, reservation.id));
    refresh();
    return { isOk: true, message: "Facture annulée. Prévenez le client." };
  } catch (error) {
    return explain(error);
  }
}

/**
 * Record a payment received at the farm.
 *
 * Args :
 * paymentId (number): payment to update.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function confirmOnSitePayment(paymentId: number): Promise<ActionResult> {
  await requireAdmin();
  try {
    const isChanged: boolean = await markPaidOnSite(getPool(), Number(paymentId));
    refreshCalendarLater();
    refresh();
    return isChanged ? { isOk: true, message: "Paiement enregistré." } : failure("Ce paiement a déjà changé.");
  } catch (error) {
    return explain(error);
  }
}

/**
 * Record a booking taken by phone or on site.
 *
 * Args :
 * form (FormData): details of the booking.
 *
 * Return :
 * The reason of a refusal, a success opens the reservation (Promise<ActionResult>)
 */
export async function createReservation(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const contact: ContactFields = normaliseContact({
    name: readText(form, "name"), email: readText(form, "email"), phone: readText(form, "phone"),
    comment: readText(form, "comment"),
  });
  const errors = validateContact(contact);
  // Someone who calls may have no email address
  if (!contact.email) delete errors.email;
  const firstError: string | undefined = Object.values(errors)[0];
  if (firstError) return failure(firstError);

  const startMinute: number = readTime(form, "start");
  const priceCents: number | null = readText(form, "price") ? readAmount(form, "price") : null;
  const activityId: number = readCount(form, "activity");
  const durationMinutes: number = readCount(form, "duration");
  // The start stays empty for a shared session, and is checked with the period
  if ([activityId, durationMinutes].some(Number.isNaN)) return failure("Indiquez l'activité et la durée.");
  if (Number.isNaN(priceCents)) return failure("Indiquez un prix valable, par exemple 80 ou 82.50.");

  const isPaid: boolean = form.has("isPaid");
  let publicId: string;
  try {
    const [activities] = await getPool().query<RowDataPacket[]>("SELECT audience FROM activities WHERE id = ?", [activityId]);
    const audience: Audience = activities[0]?.audience ?? "public";
    const group: GroupDetails | null = isInvoiced(audience) ? readGroup(form) : null;
    const groupError: string | undefined = group ? Object.values(validateGroup(group, audience))[0] : undefined;
    if (groupError) return failure(groupError);
    const ban: Ban | null = form.has("ignoresBan") ? null : await findBan(getPool(), contact);
    if (ban) {
      return failure(`Cette personne correspond à un bannissement${ban.reason && ` (motif : ${ban.reason})`}. Cochez la case pour réserver quand même.`);
    }
    publicId = await createByAdmin(getPool(), {
      activityId, date: readText(form, "date"), startMinute, durationMinutes, contact, group, priceCents, isPaid,
      allowClose: form.has("allowClose"), allowOverflow: form.has("allowOverflow"), hasSupport: isInvoiced(audience) && form.has("support"),
      programme: readLimitedText(form, "programme", "Programme de la visite", 1000, false),
      party: {
        babies: 0, children: readCount(form, "children"), juniors: readCount(form, "juniors"),
        teens: readCount(form, "teens"), adults: readCount(form, "adults"),
      },
    });
    refreshCalendarLater();
    const reservation: Reservation | null = await getReservation(getPool(), publicId);
    if (reservation?.support) {
      // The recurring task sends this email when it fails now
      await sendFirstSheet(reservation);
    } else if (reservation && contact.email) {
      const { moveNoticeHours } = await getSettings(getPool());
      await notify(reservation.group
        ? await prepareGroupConfirmation(getPool(), reservation)
        : await attachInvitation(getPool(), await attachTicket(getPool(), buildConfirmationMail(reservation, false, moveNoticeHours, !isPaid), reservation), reservation));
    }
  } catch (error) {
    return explain(error);
  }
  redirect(`/admin/reservations/${publicId}`);
}

/**
 * Send the preparation sheet of a visit typed in the panel, which also confirms the visit.
 *
 * Args :
 * reservation (Reservation): visit with an accepted support.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function sendFirstSheet(reservation: Reservation): Promise<void> {
  try {
    const support: Support = (await getSupport(getPool(), reservation.id))!;
    await sendOnce(getPool(), support.id, "preparation_sent_at", async () => {
      await sendPreparation(getPool(), reservation, sendMail);
    }, "school_supports");
  } catch (error) {
    logger.error("Preparation sheet could not be sent", { error, publicId: reservation.publicId });
  }
}

/**
 * Warn about reservations already present in a period.
 *
 * Args :
 * count (number): number of reservations.
 *
 * Return :
 * The warning, or an empty text (string)
 */
function warnAbout(count: number): string {
  return count > 0 ? ` Attention : ${count} réservation(s) existent déjà sur cette période et restent valables. Pour les annuler, utilisez la page Annulation.` : "";
}

/**
 * Add a blocked slot or closed days.
 *
 * Args :
 * kind (string): type of entry.
 * form (FormData): dates, times and label.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function addCalendarEntry(kind: EntryKind, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const date: string = readText(form, "date");
  const label: string = readText(form, "label").slice(0, 120);
  if (!isValidDate(date) || date < farmToday(new Date())) return failure("Indiquez une date à venir.");
  try {
    let warning: string = "";
    if (kind === "closures") {
      const dateTo: string = readText(form, "dateTo") || date;
      if (!isValidDate(dateTo) || dateTo < date) return failure("La fin doit suivre le début.");
      if (!label) return failure("Indiquez un motif, par exemple Noël.");
      await addClosure(getPool(), date, dateTo, label);
      warning = warnAbout(await countReservations(getPool(), date, dateTo));
    } else {
      const start: number = readTime(form, "start");
      const end: number = readTime(form, "end");
      if (!(start < end)) return failure("Indiquez une heure de fin après le début.");
      await addBlock(getPool(), date, start, end, label);
      warning = warnAbout(await countReservations(getPool(), date, date, start, end));
    }
    refresh();
    return { isOk: true, message: `Enregistré.${warning}` };
  } catch (error) {
    return explain(error);
  }
}

/**
 * Create or change the special hours of a period.
 *
 * Args :
 * id (number | null): period to change, null for a new one.
 * form (FormData): dates, activities and hours of the week.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function savePeriod(id: number | null, form: FormData): Promise<ActionResult> {
  await requireAdmin();
  try {
    // Each ticked activity sends a field named after its identifier
    const chosenIds: number[] = [...form.keys()].flatMap((name) => name.match(/^activity-(\d{1,9})$/)?.[1] ?? []).map(Number);
    await saveSpecialPeriod(getPool(), id === null ? null : Number(id), {
      dateFrom: readText(form, "dateFrom"), dateTo: readText(form, "dateTo"), label: readText(form, "label").slice(0, 120),
      activityIds: form.has("isLimited") ? chosenIds : null, week: readWeek(form),
    });
    refresh();
    return { isOk: true, message: "Horaires enregistrés. Les réservations existantes restent valables." };
  } catch (error) {
    return explain(error);
  }
}

/**
 * Remove an exception from the calendar.
 *
 * Args :
 * kind (string): type of entry.
 * id (number): entry to remove.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function deleteCalendarEntry(
  kind: EntryKind | "special_periods", id: number,
): Promise<ActionResult> {
  await requireAdmin();
  // Arguments come from the browser, so their types prove nothing
  if (!["blocks", "closures", "special_periods"].includes(kind) || !Number.isInteger(id)) return SERVER_ERROR;
  try {
    await removeEntry(getPool(), kind, id);
    refresh();
    return { isOk: true, message: "Supprimé." };
  } catch (error) {
    return explain(error);
  }
}

/**
 * Read the online calendar and copy the reservations without waiting for the recurring task.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function syncCalendarNow(): Promise<ActionResult> {
  await requireAdmin();
  try {
    const result: FarmSync | null = await syncFarmCalendar();
    refresh();
    if (!result) return failure("Aucun agenda en ligne n'est configuré.");
    if (!result.blocks) return failure("Une synchronisation est déjà en cours. Réessayez dans un instant.");
    if (result.failed > 0) {
      return failure("La synchronisation est incomplète. Les blocages déjà connus restent actifs. Réessayez dans quelques minutes.");
    }
    return { isOk: true, message: "Agenda synchronisé." };
  } catch (error) {
    return explain(error);
  }
}
