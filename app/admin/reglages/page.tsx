import type { Metadata } from "next";
import { connection } from "next/server";
import { saveAdultsText, saveBookingDelays, saveCancellationText, saveFarmHours, saveInvoiceSettings } from "@/app/admin/content-actions";
import { saveSupportOptions } from "@/app/admin/school-actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field, TextArea } from "@/components/admin/fields";
import { WeekFields } from "@/components/admin/week-fields";
import { getCancellationTemplate, getWeek } from "@/lib/admin/settings";
import type { MailTemplate } from "@/lib/admin/settings";
import { requireAdmin } from "@/lib/admin-session";
import { getSettings } from "@/lib/booking/calendar";
import type { Settings } from "@/lib/booking/calendar";
import { getAdultsInfo } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { getInvoiceAccount } from "@/lib/invoices/invoices";
import type { InvoiceAccount } from "@/lib/invoices/invoices";
import { getSheetDefaults, getSupportRates, MIN_PAID_PUPILS } from "@/lib/school/rates";
import type { SheetDefaults, SupportRates } from "@/lib/school/rates";

const toFrancs = (cents: number | null): string => (cents === null ? "" : (cents / 100).toFixed(2));

export const instant = false;
export const metadata: Metadata = { title: "Réglages", robots: { index: false } };

/**
 * Settings of the whole site: usual hours, delays and shared texts.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminSettingsPage() {
  await connection();
  await requireAdmin();
  const settings: Settings = await getSettings(getPool());
  const account: InvoiceAccount = await getInvoiceAccount(getPool());
  const template: MailTemplate = await getCancellationTemplate(getPool());
  const support: SupportRates = await getSupportRates(getPool());
  const sheet: SheetDefaults = await getSheetDefaults(getPool());

  return (
    <AdminPage title="Réglages">
      <Card title="Horaires habituels">
        <p className="mb-4 text-sm">
          Ils valent pour toutes les activités sans horaires propres. Pour une date précise, utilisez l&apos;agenda.
        </p>
        <AdminForm action={saveFarmHours} submitLabel="Enregistrer les horaires" keepsValues>
          <WeekFields week={await getWeek(getPool(), null)} />
        </AdminForm>
      </Card>
      <Card title="Délais">
        <AdminForm action={saveBookingDelays} submitLabel="Enregistrer les délais" keepsValues>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Réserver au plus tard (heures avant)" name="minNoticeHours" type="number" min={0} max={720} defaultValue={settings.minNoticeHours} required />
            <Field label="Déplacer au plus tard (heures avant)" name="moveNoticeHours" type="number" min={1} max={720} defaultValue={settings.moveNoticeHours} required />
            <Field label="Marge entre deux réservations (minutes)" name="bufferMinutes" type="number" min={0} max={240} defaultValue={settings.bufferMinutes} required />
            <Field label="Blocage du créneau avant paiement (minutes)" name="holdMinutes" type="number" min={5} max={60} defaultValue={settings.holdMinutes} required />
          </div>
          <p className="text-sm">Ces délais s&apos;appliquent aussitôt, y compris aux réservations existantes pour le déplacement. Adaptez aussi les conditions générales.</p>
        </AdminForm>
      </Card>
      <Card title="Factures">
        <AdminForm action={saveInvoiceSettings} submitLabel="Enregistrer le compte" keepsValues>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="IBAN" name="iban" defaultValue={account.iban.replace(/(.{4})(?=.)/g, "$1 ")} maxLength={40} autoComplete="off" required />
            <Field label="Titulaire du compte" name="creditor" defaultValue={account.creditor} maxLength={70} required />
          </div>
          <p className="text-sm">
            Compte qui reçoit les paiements des écoles et des garderies. Sans IBAN, leurs pages ne peuvent pas être publiées. Le nom
            doit être celui du titulaire à la banque.
          </p>
        </AdminForm>
      </Card>
      <Card title="L'école à la ferme">
        <AdminForm action={saveSupportOptions} submitLabel="Enregistrer le soutien" keepsValues>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Journée (4 h ou plus) : prix par élève en CHF" name="dayPupil" inputMode="decimal" defaultValue={toFrancs(support.day.pupilCents)} required />
            <Field label="Journée : part du canton en CHF" name="dayCanton" inputMode="decimal" defaultValue={toFrancs(support.day.cantonCents)} />
            <Field label="Demi-journée : prix par élève en CHF" name="halfPupil" inputMode="decimal" defaultValue={toFrancs(support.half.pupilCents)} required />
            <Field label="Demi-journée : part du canton en CHF" name="halfCanton" inputMode="decimal" defaultValue={toFrancs(support.half.cantonCents)} />
          </div>
          <p className="text-sm">
            Une classe paie pour {MIN_PAID_PUPILS} élèves au moins. Sans part du canton, les écoles ne peuvent pas demander le soutien pour cette
            durée. Adaptez aussi la note sous les tarifs de l&apos;excursion scolaire.
          </p>
          <fieldset className="space-y-4">
            <legend className="font-bold">Textes de départ de la feuille de préparation</legend>
            <Field label="Thème de la visite" name="theme" defaultValue={sheet.theme} maxLength={200} required />
            <TextArea label="Objectifs pédagogiques" name="goals" rows={2} defaultValue={sheet.goals} maxLength={300} required />
            <Field label="Début du programme, avant les ateliers choisis" name="welcome" defaultValue={sheet.welcome} maxLength={200} required />
            <Field label="En cas de mauvais temps" name="badWeather" defaultValue={sheet.badWeather} maxLength={200} required />
            <Field label="Équipement des élèves" name="clothing" defaultValue={sheet.clothing} maxLength={150} required />
          </fieldset>
        </AdminForm>
      </Card>
      <Card title="Texte sur les adultes">
        <AdminForm action={saveAdultsText} submitLabel="Enregistrer le texte" keepsValues>
          <TextArea label="Affiché sous « Plus d'infos », sauf pour les forfaits qui comprennent des adultes" name="adultsInfo" rows={3} defaultValue={await getAdultsInfo(getPool())} maxLength={1000} required />
        </AdminForm>
      </Card>
      <Card title="Mail d'annulation">
        <p className="mb-4 text-sm">
          Modèle du mail préparé par la page Annulation. Le site remplace {"{date}"}, {"{heures}"} et {"{lien}"}, qui mène à
          « Mes réservations ». Le même message part à tous les clients : n&apos;y mettez pas de nom.
        </p>
        <AdminForm action={saveCancellationText} submitLabel="Enregistrer le modèle" keepsValues>
          <Field label="Objet" name="subject" defaultValue={template.subject} maxLength={150} required />
          <TextArea label="Message" name="body" rows={14} defaultValue={template.body} maxLength={3000} required />
        </AdminForm>
      </Card>
    </AdminPage>
  );
}
