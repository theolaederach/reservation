import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  haltNewsletter, removeNewsletter, removeNewsletterPhoto, saveNewsletter, startNewsletter, testNewsletter, uploadNewsletterPhoto,
} from "@/app/admin/newsletter-actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { NewsletterFields } from "@/components/admin/newsletter-fields";
import { PhotoInput } from "@/components/admin/photo-input";
import { MAX_PHOTO_BYTES } from "@/lib/admin/images";
import { describeSending, getSendingTone } from "@/lib/admin/labels";
import { requireAdmin } from "@/lib/admin-session";
import { getPool } from "@/lib/db/pool";
import { formatCount } from "@/lib/format";
import { buildNewsletterMail } from "@/lib/mail/newsletter";
import { getNewsletter } from "@/lib/newsletter/newsletters";
import type { Newsletter } from "@/lib/newsletter/newsletters";
import { readDailyLimit } from "@/lib/newsletter/send";
import { countSubscribers } from "@/lib/newsletter/subscription";

export const instant = false;
export const metadata: Metadata = { title: "Modifier une newsletter", robots: { index: false } };

/**
 * One newsletter: texts, photo, preview and sending.
 *
 * Args :
 * params (Promise): identifier of the newsletter.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminNewsletterPage({ params }: PageProps<"/admin/newsletter/[id]">) {
  await connection();
  await requireAdmin();
  const id: number = Number((await params).id);
  const newsletter: Newsletter | null = Number.isSafeInteger(id) ? await getNewsletter(getPool(), id) : null;
  if (!newsletter) notFound();
  const { isDraft, pending, photoId } = newsletter;
  const subscribers: number = await countSubscribers(getPool());

  return (
    <AdminPage title={newsletter.subject}>
      <Card title={describeSending(newsletter)} tone={getSendingTone(newsletter)}>
        <div className="space-y-4">
          {isDraft && (
            <p className="text-sm">
              Envoyez-vous d&apos;abord un essai. L&apos;envoi aux abonnés commence dans les 15 minutes environ, avec au plus{" "}
              {readDailyLimit(process.env)} mails par 24 heures. Le reste part les jours suivants.
            </p>
          )}
          <div className="flex flex-wrap items-start gap-4">
            <AdminForm action={testNewsletter.bind(null, id)} submitLabel="M'envoyer un essai" isDiscreet />
            {/* One form for both actions, so its message stays visible when the state changes */}
            {(isDraft || pending > 0) && (
              <AdminForm
                action={isDraft ? startNewsletter.bind(null, id) : haltNewsletter.bind(null, id)}
                submitLabel={isDraft ? "Envoyer aux abonnés" : "Arrêter l'envoi"}
                confirmation={isDraft ? `Envoyer cette newsletter à ${formatCount(subscribers, "abonné")} ?` : "Arrêter l'envoi ? Les mails déjà partis ne peuvent pas être repris."}
                isDiscreet={!isDraft}
              />
            )}
            {isDraft && (
              <AdminForm action={removeNewsletter.bind(null, id)} submitLabel="Supprimer" confirmation="Supprimer ce brouillon ?" isDiscreet />
            )}
          </div>
        </div>
      </Card>
      {isDraft && (
        <>
          <Card title="Textes">
            <AdminForm action={saveNewsletter.bind(null, id)} submitLabel="Enregistrer" keepsValues>
              <NewsletterFields content={newsletter} />
            </AdminForm>
          </Card>
          <Card title="Photo (facultative)">
            <div className="space-y-4">
              <AdminForm action={uploadNewsletterPhoto.bind(null, id)} submitLabel={photoId ? "Remplacer la photo" : "Ajouter la photo"}>
                <PhotoInput maxBytes={MAX_PHOTO_BYTES} />
              </AdminForm>
              {photoId && <AdminForm action={removeNewsletterPhoto.bind(null, id)} submitLabel="Retirer la photo" isDiscreet />}
            </div>
          </Card>
        </>
      )}
      <Card title="Aperçu du contenu enregistré">
        <iframe title="Aperçu" sandbox="" srcDoc={buildNewsletterMail(newsletter, "", null).html} className="h-[40rem] w-full rounded-md border border-bark/20 bg-white" />
      </Card>
    </AdminPage>
  );
}
