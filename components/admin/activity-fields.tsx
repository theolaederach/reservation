import { Field, TextArea } from "@/components/admin/fields";
import type { ActivityTexts } from "@/lib/admin/activities";

/**
 * Text fields shared by the creation and the editing of an activity.
 *
 * Args :
 * texts (ActivityTexts | undefined): current texts, none for a new activity.
 *
 * Return :
 * The fields (JSX.Element)
 */
export function ActivityFields({ texts }: { texts?: ActivityTexts }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Titre" name="title" defaultValue={texts?.title} maxLength={120} required />
        <Field
          label="Adresse de la page, sans la barre, par exemple traite"
          name="slug"
          defaultValue={texts?.slug}
          maxLength={60}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          title="Lettres minuscules sans accent, chiffres et tirets"
          autoCapitalize="none"
          required
        />
      </div>
      {texts && <p className="text-sm">Changer l&apos;adresse casse les liens existants, par exemple ceux du site principal.</p>}
      <TextArea label="Résumé, affiché sur l'accueil et en haut de la page" name="summary" rows={2} defaultValue={texts?.summary} maxLength={300} required />
      <TextArea label="Description" name="description" rows={6} defaultValue={texts?.description} maxLength={5000} required />
      <TextArea label="Note sous les tarifs (facultatif)" name="priceNote" rows={2} defaultValue={texts?.priceNote} maxLength={300} />
    </>
  );
}
