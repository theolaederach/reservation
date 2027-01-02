import {
  answerSupport, deleteSignedSheet, resendSheet, saveSheet, uploadSignedSheet,
} from "@/app/admin/school-actions";
import { AdminForm } from "@/components/admin/admin-form";
import { Card } from "@/components/admin/admin-page";
import { Field, INPUT_STYLE, TextArea } from "@/components/admin/fields";
import { formatInstant, formatPrice } from "@/lib/format";
import type { DocumentKind, SchoolDocument } from "@/lib/school/documents";
import type { Support } from "@/lib/school/support";

const DOCUMENT_LABELS: Record<DocumentKind, string> = {
  preparation: "Feuille de préparation", statement: "Décompte et évaluation", signed: "Document signé",
};

/**
 * Support of "L'école à la ferme" for one visit: answer of the farm, sheets and signed copy.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * support (Support): support asked by the school.
 * documents (SchoolDocument[]): sheets of the visit, latest first.
 * isConfirmed (boolean): true when the visit has a date and is not cancelled.
 * isOver (boolean): true from the day of the visit.
 * canDecide (boolean): true while the invoice is not paid.
 *
 * Return :
 * The card (JSX.Element)
 */
export function SchoolCard({ publicId, support, documents, isConfirmed, isOver, canDecide }: {
  publicId: string; support: Support; documents: SchoolDocument[]; isConfirmed: boolean; isOver: boolean; canDecide: boolean;
}) {
  const { status, texts } = support;
  const isAccepted: boolean = status === "accepted";
  const isSigned: boolean = documents.some((document) => document.kind === "signed");
  const accept = (label: string, isDiscreet: boolean) => (
    <AdminForm key="accept" action={answerSupport.bind(null, publicId, true)} submitLabel={label} isDiscreet={isDiscreet} />
  );
  const refuse = (label: string, confirmation: string) => (
    <AdminForm key="refuse" action={answerSupport.bind(null, publicId, false)} submitLabel={label} confirmation={confirmation} isDiscreet />
  );

  return (
    <Card title="Soutien de L'école à la ferme" tone={status === "requested" ? "action" : isAccepted ? undefined : "muted"}>
      <div className="space-y-6">
        {status === "requested" && (
          <div className="space-y-4">
            <p>
              L&apos;école demande le soutien : la classe paie {formatPrice(support.classCents)} et le canton verse {formatPrice(support.cantonCents)}.
              Sans soutien, le prix est de {formatPrice(support.fullPriceCents)}. La facture part avec votre réponse.
            </p>
            {isConfirmed && (
              <div className="flex flex-wrap items-start gap-4">
                {accept("Accepter le soutien", false)}
                {refuse("Refuser", "Refuser le soutien et envoyer la facture au prix habituel ?")}
              </div>
            )}
          </div>
        )}
        {status === "refused" && (
          <div className="space-y-4">
            <p>Soutien refusé : l&apos;école paie le prix habituel et ne reçoit aucune feuille.</p>
            {isConfirmed && canDecide && accept("Accepter finalement le soutien", true)}
          </div>
        )}
        {isAccepted && (
          <>
            <p>
              Soutien accepté : le canton verse {formatPrice(support.cantonCents)}.{" "}
              {support.isStatementSent
                ? isSigned ? "Le document signé est enregistré." : "En attente du document signé."
                : "Le décompte part le lendemain de la visite, à 8h."}
            </p>
            {isConfirmed && (
              <div className="flex flex-wrap items-start gap-4">
                <AdminForm key="preparation" action={resendSheet.bind(null, publicId, "preparation")} submitLabel="Renvoyer la préparation" isDiscreet />
                {isOver && (
                  <AdminForm
                    key="statement"
                    action={resendSheet.bind(null, publicId, "statement")}
                    submitLabel={support.isStatementSent ? "Renvoyer le décompte" : "Envoyer le décompte maintenant"}
                    isDiscreet
                  />
                )}
                {canDecide && refuse("Retirer le soutien", "Retirer le soutien et envoyer une nouvelle facture au prix habituel ?")}
              </div>
            )}
          </>
        )}
        {status !== "refused" && (
          <details className="rounded-md border border-bark/30 p-4">
            <summary className="cursor-pointer font-bold">Textes de la feuille de préparation</summary>
            <div className="mt-4">
              <AdminForm action={saveSheet.bind(null, publicId)} submitLabel="Enregistrer les textes" keepsValues>
                <Field label="Thème de la visite" name="theme" defaultValue={texts.theme} maxLength={200} required />
                <TextArea label="Objectifs pédagogiques" name="goals" rows={2} defaultValue={texts.goals} maxLength={300} required />
                <TextArea label="Programme, une étape par ligne" name="programme" rows={5} defaultValue={texts.programme} maxLength={1000} required />
                <Field label="En cas de mauvais temps" name="badWeather" defaultValue={texts.badWeather} maxLength={200} required />
                <Field label="Équipement des élèves" name="clothing" defaultValue={texts.clothing} maxLength={150} required />
              </AdminForm>
            </div>
          </details>
        )}
        {documents.length > 0 && (
          <div>
            <h3 className="font-bold">Documents</h3>
            <ul className="mt-2 space-y-3">
              {documents.map((document) => (
                <li key={document.id}>
                  <a href={`/admin/reservations/${publicId}/documents/${document.id}`} target="_blank" className="underline">
                    {DOCUMENT_LABELS[document.kind]}
                  </a>
                  , {formatInstant(document.createdAt)}{document.isReplaced && " (remplacé)"}
                  {document.kind === "signed" && (
                    <div className="mt-1">
                      <AdminForm
                        action={deleteSignedSheet.bind(null, publicId, document.id)}
                        submitLabel="Supprimer ce document"
                        confirmation="Supprimer ce document signé ?"
                        isDiscreet
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {isAccepted && (
          <AdminForm action={uploadSignedSheet.bind(null, publicId)} submitLabel="Enregistrer le document signé" isDiscreet>
            <label className="block text-sm font-bold">
              Document signé (PDF ou photo, 10 Mo au maximum)
              <input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" required className={`${INPUT_STYLE} font-normal`} />
            </label>
          </AdminForm>
        )}
      </div>
    </Card>
  );
}
