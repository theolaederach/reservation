import { Field, TextArea } from "@/components/admin/fields";
import type { NewsletterContent } from "@/lib/newsletter/newsletters";

/**
 * Text fields of a newsletter.
 *
 * Args :
 * content (NewsletterContent | undefined): saved texts, undefined for a new newsletter.
 *
 * Return :
 * The fields (JSX.Element)
 */
export function NewsletterFields({ content }: { content?: NewsletterContent }) {
  return (
    <>
      <Field label="Objet" name="subject" defaultValue={content?.subject} maxLength={150} required />
      <TextArea label="Texte (laissez une ligne vide entre deux paragraphes)" name="body" rows={12} defaultValue={content?.body} maxLength={10_000} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Texte du bouton (facultatif)" name="buttonLabel" defaultValue={content?.buttonLabel ?? ""} maxLength={60} placeholder="Réserver une activité" />
        <Field label="Lien du bouton (facultatif)" name="buttonUrl" type="url" defaultValue={content?.buttonUrl ?? ""} maxLength={500} placeholder="https://" />
      </div>
    </>
  );
}
