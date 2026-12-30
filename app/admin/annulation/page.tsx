import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { cancelWholePeriod } from "@/app/admin/cancellation-actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { CancellationMail } from "@/components/admin/cancellation-mail";
import { Field } from "@/components/admin/fields";
import { fillCancellationTemplate, listAffected, readCancelledPeriod } from "@/lib/admin/cancellation";
import type { AffectedReservation, CancelledPeriod } from "@/lib/admin/cancellation";
import { AdminError } from "@/lib/admin/forms";
import { getCancellationTemplate } from "@/lib/admin/settings";
import type { MailTemplate } from "@/lib/admin/settings";
import { requireAdmin } from "@/lib/admin-session";
import { appUrl } from "@/lib/app-url";
import type { ReservationStatus } from "@/lib/booking/reservations";
import { farmToday } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { FARM } from "@/lib/farm";
import { formatDate, formatTime } from "@/lib/format";

export const instant = false;
export const metadata: Metadata = { title: "Annulation", robots: { index: false } };

const FIELDS = ["du", "au", "de", "a"] as const;

/**
 * Describe a reservation on one line.
 *
 * Args :
 * reservation (AffectedReservation): reservation to describe.
 *
 * Return :
 * The description (string)
 */
function describe({ name, title, date, startMinute, endMinute }: AffectedReservation): string {
  return `${name || "Sans nom"} : ${title}, ${formatDate(date)}, ${formatTime(startMinute)} à ${formatTime(endMinute)}`;
}

/**
 * Cancellation of a whole period, then the email that warns its customers.
 *
 * Args :
 * searchParams (Promise): period to cancel, kept in the address so the page can be reloaded.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminCancellationPage({ searchParams }: PageProps<"/admin/annulation">) {
  await connection();
  await requireAdmin();
  const query = await searchParams;
  const form = new FormData();
  for (const name of FIELDS) {
    const value: string | string[] | undefined = query[name];
    form.set(name, typeof value === "string" ? value : "");
  }
  const valueOf = (name: string): string => String(form.get(name));

  let period: CancelledPeriod | null = null;
  let error: string = "";
  if (valueOf("du")) {
    try {
      period = readCancelledPeriod(form);
    } catch (caught) {
      if (!(caught instanceof AdminError)) throw caught;
      error = caught.message;
    }
  }
  const affected: AffectedReservation[] = period ? await listAffected(getPool(), period) : [];
  const withStatus = (status: ReservationStatus): AffectedReservation[] => affected.filter((item) => item.status === status);
  const [confirmed, paying] = [withStatus("confirmed"), withStatus("awaiting_payment")];
  // The email invites to choose a date online, which schools and childcare groups cannot do
  const cancelled: AffectedReservation[] = withStatus("to_reschedule").filter(({ isGroup }) => !isGroup);
  const groups: AffectedReservation[] = withStatus("to_reschedule").filter(({ isGroup }) => isGroup);
  const unreachable: AffectedReservation[] = cancelled.filter(({ email }) => !email);
  const mail: MailTemplate | null =
    period && fillCancellationTemplate(await getCancellationTemplate(getPool()), period, appUrl("/mes-reservations"));

  return (
    <AdminPage title="Annulation">
      <Card title="1. Choisir la plage">
        <p className="mb-4 text-sm">
          Par exemple en cas de maladie. Sans heures, les journées entières sont annulées. Rien ne change avant l&apos;étape 2.
        </p>
        <form action="/admin/annulation" className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Premier jour" name="du" type="date" min={farmToday(new Date())} defaultValue={valueOf("du")} required />
            <Field label="Dernier jour (facultatif)" name="au" type="date" min={farmToday(new Date())} defaultValue={valueOf("au")} />
            <Field label="Début (facultatif)" name="de" type="time" defaultValue={valueOf("de")} />
            <Field label="Fin (facultatif)" name="a" type="time" defaultValue={valueOf("a")} />
          </div>
          {error && <p role="alert" className="rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{error}</p>}
          <button type="submit" className="pressable rounded-md bg-bark px-6 py-2.5 text-white hover:bg-bark-dark">Voir les réservations</button>
        </form>
      </Card>
      {period && mail && (
        // A new period starts with fresh boxes and messages
        <div key={FIELDS.map(valueOf).join("|")} className="space-y-6">
          <Card title="2. Annuler">
            <AdminForm
              action={cancelWholePeriod}
              submitLabel="Annuler la plage"
              confirmation="Bloquer cette plage et annuler les réservations cochées ?"
            >
              {FIELDS.map((name) => <input key={name} type="hidden" name={name} value={valueOf(name)} />)}
              <p className="text-sm">
                La plage est bloquée pour de nouvelles réservations. Les clients cochés gardent leur paiement et ont 12 mois pour
                choisir une autre date en ligne. Le site ne leur envoie aucun courriel : passez ensuite à l&apos;étape 3.
              </p>
              {confirmed.length === 0 && <p>Aucune réservation confirmée à annuler sur cette plage.</p>}
              <ul className="space-y-2">
                {confirmed.map((item) => (
                  <li key={item.publicId}>
                    <label className="flex items-start gap-2 text-sm">
                      <input type="checkbox" name="reservation" value={item.publicId} defaultChecked className="mt-0.5 size-4 accent-bark" />
                      <span className="min-w-0 break-words">{describe(item)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              {paying.length > 0 && (
                <div className="rounded-md border border-red-800 bg-red-50 p-3 text-sm text-red-900">
                  <p>Paiement en cours. Rechargez la page dans quelques minutes, puis annulez encore une fois la plage :</p>
                  <ul>{paying.map((item) => <li key={item.publicId}>{describe(item)}</li>)}</ul>
                </div>
              )}
              <Field label="Motif (facultatif, visible seulement ici et dans l'agenda du panel)" name="reason" maxLength={120} />
            </AdminForm>
          </Card>
          <Card title="3. Prévenir les clients">
            {groups.length > 0 && (
              <div className="mb-4 rounded-md bg-meadow-light p-3 text-sm">
                <p>Écoles et garderies à appeler : elles ne choisissent pas leur date en ligne et ne reçoivent pas ce mail.</p>
                <ul>{groups.map((item) => <li key={item.publicId}><Link href={`/admin/reservations/${item.publicId}`} className="underline">{describe(item)}</Link></li>)}</ul>
              </div>
            )}
            {cancelled.length === 0 && groups.length === 0 && <p>Aucun client à prévenir pour le moment. Annulez d&apos;abord la plage.</p>}
            {cancelled.length > unreachable.length && (
              <>
                <p className="mb-4 text-sm">
                  Le mail s&apos;ouvre dans votre app, avec votre adresse. Vous pouvez encore le modifier avant de l&apos;envoyer. Les
                  clients sont en copie cachée (Cci). Ceux qui ont déjà choisi une autre date ne figurent plus ici. Le modèle se
                  change dans les <Link href="/admin/reglages" className="underline">réglages</Link>.
                </p>
                <CancellationMail
                  to={FARM.email}
                  recipients={cancelled.filter(({ email }) => email).map((item) => ({ publicId: item.publicId, email: item.email, label: describe(item) }))}
                  subject={mail.subject}
                  body={mail.body}
                />
              </>
            )}
            {unreachable.length > 0 && (
              <div className="mt-6">
                <p className="font-bold">Sans adresse courriel, à appeler :</p>
                <ul className="text-sm">
                  {unreachable.map((item) => <li key={item.publicId}>{describe(item)}, {item.phone || "sans téléphone"}</li>)}
                </ul>
              </div>
            )}
          </Card>
        </div>
      )}
    </AdminPage>
  );
}
