import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { changeNotes, sendCandidateMessage } from "@/app/admin/stages/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { TextArea } from "@/components/admin/fields";
import { MailDraft } from "@/components/stages/mail-draft";
import { StatusForm } from "@/components/stages/status-form";
import { requireAdmin } from "@/lib/admin-session";
import { farmToday, toFarmTime } from "@/lib/booking/time";
import type { FarmTime } from "@/lib/booking/time";
import { getStagesPool } from "@/lib/db/stages-pool";
import { formatDate, formatShortDate, formatTime } from "@/lib/format";
import { APPLICATION_STATUS_LABELS, APPLICATION_TONES, getApplication } from "@/lib/stages/applications";
import type { Application } from "@/lib/stages/applications";
import { findConflicts } from "@/lib/stages/periods";
import type { Period } from "@/lib/stages/periods";
import { fillTemplate, getTemplates } from "@/lib/stages/templates";
import { computeAge, countDays, describeDuration } from "@/lib/stages/validation";

export const instant = false;
export const metadata: Metadata = { title: "Candidature", robots: { index: false } };

/**
 * One application: answers, status, notes and emails.
 *
 * Args :
 * params (Promise): identifier of the application.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminInternshipPage({ params }: PageProps<"/admin/stages/[id]">) {
  await connection();
  await requireAdmin();
  const { id } = await params;
  const application: Application | null = /^\d{1,9}$/.test(id) ? await getApplication(getStagesPool(), Number(id)) : null;
  if (!application) notFound();
  const conflicts: Period[] = await findConflicts(getStagesPool(), application);
  const templates = await getTemplates(getStagesPool());
  const received: FarmTime = toFarmTime(application.submittedAt);
  const facts: [string, string][] = [
    ["Naissance", `${formatShortDate(application.birthDate)} (${computeAge(application.birthDate, farmToday(new Date()))} ans)`],
    ["Adresse", application.address],
    ["Nationalité", application.nationality],
    ["Langue maternelle", application.motherTongue],
    ...(application.frenchLevel ? [["Niveau de français", application.frenchLevel] as [string, string]] : []),
    ["Situation", application.situation],
    ["Période", `Du ${formatDate(application.start)} au ${formatDate(application.end)}, ${describeDuration(countDays(application.start, application.end))}`],
    ["Reçue le", `${formatDate(received.date)} à ${formatTime(received.minute)}`],
  ];

  return (
    <AdminPage title={`${application.firstName} ${application.lastName}`}>
      <Card title={APPLICATION_STATUS_LABELS[application.status]} tone={APPLICATION_TONES[application.status]}>
        {conflicts.length > 0 && (
          <div className="mb-4 rounded-md border border-red-800 bg-red-50 p-3 text-red-900">
            <p className="font-bold">Cette période en chevauche une autre :</p>
            <ul className="list-disc pl-5">
              {conflicts.map((period) => (
                <li key={`${period.kind}-${period.id}`}>{period.label}, du {formatShortDate(period.start)} au {formatShortDate(period.end)}</li>
              ))}
            </ul>
          </div>
        )}
        <StatusForm id={application.id} current={application.status} />
      </Card>
      <Card title="Coordonnées et période">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[12rem_1fr]">
          <dt className="font-bold">Courriel</dt>
          <dd className="break-all"><a className="underline" href={`mailto:${application.email}`}>{application.email}</a></dd>
          <dt className="font-bold">Téléphone</dt>
          <dd><a className="underline" href={`tel:${application.phone.replace(/[^\d+]/g, "")}`}>{application.phone}</a></dd>
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="font-bold">{label}</dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </div>
          ))}
          <dt className="font-bold">CV</dt>
          <dd className="min-w-0 break-words">
            {application.cvFilename
              ? <a className="underline" href={`/admin/stages/${application.id}/cv`} download>Télécharger {application.cvOriginalName ?? "le CV"}</a>
              : "Pas de CV"}
          </dd>
        </dl>
      </Card>
      <Card title="Réponses">
        <dl className="space-y-5">
          {application.answers.map(({ question, answer }, index) => (
            <div key={index}>
              <dt className="font-bold">{index + 1}. {question}</dt>
              <dd className="mt-1 whitespace-pre-line break-words">{answer || "Sans réponse"}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card title="Notes internes">
        <AdminForm action={changeNotes.bind(null, application.id)} submitLabel="Enregistrer les notes" isDiscreet keepsValues>
          <TextArea label="Visibles seulement ici" name="notes" rows={4} maxLength={5000} defaultValue={application.notes} />
        </AdminForm>
      </Card>
      <Card title="Annoncer la réponse">
        <p className="mb-4">Le site n&apos;envoie rien : ces boutons ouvrent votre messagerie avec le texte prêt.</p>
        <div className="space-y-6">
          <MailDraft label="Mail d'acceptation" to={application.email} {...fillTemplate(templates.accept, application)} />
          <MailDraft label="Mail de refus" to={application.email} {...fillTemplate(templates.reject, application)} />
        </div>
      </Card>
      <Card title="Envoyer un message ou un rappel">
        <AdminForm action={sendCandidateMessage.bind(null, application.id)} submitLabel="Envoyer le message" confirmation={`Envoyer ce message à ${application.email} ?`}>
          <p className="text-sm">Le site ajoute « Bonjour {application.firstName} », la période et les contacts de la ferme.</p>
          <TextArea label="Message" name="message" rows={5} minLength={5} maxLength={5000} required />
        </AdminForm>
      </Card>
    </AdminPage>
  );
}
