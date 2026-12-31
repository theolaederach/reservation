import type { Metadata } from "next";
import Image from "next/image";
import { connection } from "next/server";
import { deleteGalleryPhoto, saveGalleryPhoto, saveTexts, uploadGalleryPhoto } from "@/app/admin/invitations/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field, TextArea } from "@/components/admin/fields";
import { PhotoInput } from "@/components/admin/photo-input";
import { MAX_PHOTO_BYTES } from "@/lib/admin/images";
import { listGallery, listLinkableOptions } from "@/lib/admin/invitations";
import type { GalleryPhoto, LinkableOption } from "@/lib/admin/invitations";
import { requireAdmin } from "@/lib/admin-session";
import { getPool } from "@/lib/db/pool";
import { getInvitationTexts } from "@/lib/invitations/gallery";
import { INVITATION_TEXT_GROUPS } from "@/lib/invitations/texts";
import type { InvitationTextCode, InvitationTextField, InvitationTexts } from "@/lib/invitations/texts";

export const instant = false;
export const metadata: Metadata = { title: "Invitations", robots: { index: false } };

/**
 * Description, place and linked activities of a photo.
 *
 * Args :
 * options (LinkableOption[]): choices of the programme.
 * photo (GalleryPhoto | undefined): photo to change, undefined for a new one.
 * nextPosition (number): place of a new photo.
 *
 * Return :
 * The fields (JSX.Element)
 */
function PhotoFields({ options, photo, nextPosition }: { options: LinkableOption[]; photo?: GalleryPhoto; nextPosition: number }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
        <Field label="Description" name="alt" defaultValue={photo?.alt} maxLength={120} required />
        <Field label="Position" name="position" type="number" min={0} max={999} defaultValue={photo?.position ?? nextPosition} required />
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-bold">Proposée en premier avec</legend>
        {options.map((option) => (
          <label key={option.id} className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="option" value={option.id} defaultChecked={photo?.optionIds.includes(option.id)} className="mt-0.5 size-4 accent-bark" />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>
    </>
  );
}

/**
 * Texts and photos of the invitations that customers print.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminInvitationsPage() {
  await connection();
  await requireAdmin();
  const texts: InvitationTexts = await getInvitationTexts(getPool());
  const photos: GalleryPhoto[] = await listGallery(getPool());
  const options: LinkableOption[] = await listLinkableOptions(getPool());
  const nextPosition: number = Math.min(999, Math.max(0, ...photos.map((photo) => photo.position)) + 1);

  return (
    <AdminPage title="Invitations">
      <Card title="Textes">
        <p className="mb-4 text-sm">
          Le site remplace les mots entre accolades, comme {"{prénom}"} : gardez-les. Un texte trop long est réduit pour tenir sur le carton.
        </p>
        <AdminForm action={saveTexts} submitLabel="Enregistrer les textes" keepsValues>
          {INVITATION_TEXT_GROUPS.map((group) => (
            <fieldset key={group.title} className="space-y-4 border-t border-bark/30 pt-4">
              <legend className="pr-3 font-bold">{group.title}</legend>
              {(Object.entries(group.fields) as [InvitationTextCode, InvitationTextField][]).map(([code, { label, maxLength, rows }]) =>
                rows
                  ? <TextArea key={code} label={label} name={code} rows={rows} maxLength={maxLength} defaultValue={texts[code]} required />
                  : <Field key={code} label={label} name={code} maxLength={maxLength} defaultValue={texts[code]} required />,
              )}
            </fieldset>
          ))}
        </AdminForm>
      </Card>

      <Card title="Ajouter une photo">
        <AdminForm action={uploadGalleryPhoto} submitLabel="Ajouter la photo">
          <PhotoInput maxBytes={MAX_PHOTO_BYTES} />
          <p className="text-sm">
            La photo s&apos;affiche dans un cercle : placez le sujet au centre. Les familles impriment ces photos : évitez les enfants
            reconnaissables sans l&apos;accord de leurs parents.
          </p>
          <PhotoFields options={options} nextPosition={nextPosition} />
        </AdminForm>
      </Card>

      <Card title={`Galerie (${photos.length})`}>
        {photos.length === 0 && <p>Aucune photo : les cartons sont créés sans image.</p>}
        <ul className="space-y-8">
          {photos.map((photo) => (
            <li key={photo.id} className="flex flex-wrap items-start gap-6 border-t border-bark/30 pt-6 first:border-0 first:pt-0">
              <div className="space-y-4 text-center">
                <Image src={photo.url} alt={photo.alt} width={320} height={320} className="size-36 rounded-full object-cover" />
                <AdminForm action={deleteGalleryPhoto.bind(null, photo.id)} submitLabel="Retirer" confirmation="Retirer cette photo de la galerie ?" isDiscreet />
              </div>
              <div className="min-w-0 flex-1 basis-72">
                <AdminForm action={saveGalleryPhoto.bind(null, photo.id)} submitLabel="Enregistrer" isDiscreet keepsValues>
                  <PhotoFields options={options} photo={photo} nextPosition={nextPosition} />
                </AdminForm>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </AdminPage>
  );
}
