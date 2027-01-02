import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  changeVisibility, removeActivity, removeOptionPhoto, removePhoto, saveActivityAdults, saveActivityAges, saveActivityGroupRules, saveActivityHours, saveActivityOptions, saveActivityProgrammes, saveActivityRates, saveActivityTexts,
  saveOptionText, uploadOptionPhoto, uploadPhoto,
} from "@/app/admin/content-actions";
import { saveFamilyPrices } from "@/app/admin/samedis/actions";
import { ActivityFields } from "@/components/admin/activity-fields";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { FamilyRateFields } from "@/components/admin/family-rate-fields";
import { Checkbox, Field, TextArea } from "@/components/admin/fields";
import { PhotoInput } from "@/components/admin/photo-input";
import { ProgrammeGrid } from "@/components/admin/programme-grid";
import { RatesEditor } from "@/components/admin/rates-editor";
import { WeekFields } from "@/components/admin/week-fields";
import { getEditableActivity, MAX_DETAILS_LENGTH, MAX_DURATION_MINUTES } from "@/lib/admin/activities";
import type { EditableActivity } from "@/lib/admin/activities";
import { MAX_PHOTO_BYTES } from "@/lib/admin/images";
import { getFamilyRate } from "@/lib/admin/sessions";
import type { FamilyRate } from "@/lib/admin/sessions";
import { getWeek } from "@/lib/admin/settings";
import { requireAdmin } from "@/lib/admin-session";
import { isInvoiced } from "@/lib/booking/groups";
import type { Interval } from "@/lib/booking/slots";
import { listAgeBands } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { formatDuration } from "@/lib/format";

export const instant = false;
export const metadata: Metadata = { title: "Modifier une activité", robots: { index: false } };

/**
 * Editing of one activity: visibility, texts, photo, rates, ages, programme with its descriptions, and hours.
 *
 * Args :
 * params (Promise): identifier of the activity.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminActivityPage({ params }: PageProps<"/admin/activites/[id]">) {
  await connection();
  await requireAdmin();
  const id: number = Number((await params).id);
  const activity: EditableActivity | null = Number.isSafeInteger(id) ? await getEditableActivity(getPool(), id) : null;
  if (!activity) notFound();

  const familyRate: FamilyRate | null = await getFamilyRate(getPool(), id);
  const ownWeek: Interval[][] = await getWeek(getPool(), id);
  const hasOwnHours: boolean = ownWeek.some((periods) => periods.length > 0);
  const week: Interval[][] = hasOwnHours ? ownWeek : await getWeek(getPool(), null);
  // A duration longer than every opening period can never be booked online
  const longest: number = Math.max(0, ...week.flat().map((period) => period.end - period.start));
  const tooLong: number[] = [...new Set(activity.rates.map((rate) => rate.durationMinutes))].filter((minutes) => minutes > longest);

  // Schools and childcare groups only have a highest number of choices
  const hasProgrammes: boolean = activity.options.length > 0 && !activity.isSession && !isInvoiced(activity.audience);

  return (
    <AdminPage title={activity.title}>
      <Card title={activity.isActive ? "Page en ligne" : "Page masquée"} tone={activity.isActive ? "good" : "muted"}>
        <div className="flex flex-wrap items-start gap-4">
          <AdminForm
            action={changeVisibility.bind(null, id, !activity.isActive)}
            submitLabel={activity.isActive ? "Masquer la page" : "Publier la page"}
            isDiscreet={activity.isActive}
          />
          {activity.isActive ? (
            <Link href={`/${activity.slug}`} className="rounded-md px-4 py-2 text-sm underline">Voir la page</Link>
          ) : !activity.isSession && !isInvoiced(activity.audience) && (
            <AdminForm action={removeActivity.bind(null, id)} submitLabel="Supprimer la page" confirmation="Supprimer cette page, ses tarifs et sa photo ?" isDiscreet />
          )}
        </div>
      </Card>

      <Card title="Textes">
        <AdminForm action={saveActivityTexts.bind(null, id)} submitLabel="Enregistrer les textes" keepsValues>
          <ActivityFields texts={activity} />
          <div className="max-w-xs">
            <Field label="Position sur l'accueil (la plus petite en premier)" name="position" type="number" min={0} max={999} defaultValue={activity.position} required />
          </div>
        </AdminForm>
      </Card>

      <Card title="Photo">
        <div className="flex flex-wrap items-start gap-6">
          {activity.photoUrl && (
            <div className="space-y-4 text-center">
              <Image src={activity.photoUrl} alt="Photo actuelle" width={320} height={320} className="size-40 rounded-full object-cover" />
              <AdminForm action={removePhoto.bind(null, id)} submitLabel="Retirer la photo" confirmation="Retirer la photo de cette page ?" isDiscreet />
            </div>
          )}
          <div className="min-w-0 flex-1 basis-64">
            <AdminForm action={uploadPhoto.bind(null, id)} submitLabel="Envoyer la photo">
              <PhotoInput maxBytes={MAX_PHOTO_BYTES} />
              <p className="text-sm">La photo s&apos;affiche dans un cercle : placez le sujet au centre.</p>
            </AdminForm>
          </div>
        </div>
      </Card>

      {familyRate ? (
        <Card title="Tarifs et places">
          <AdminForm action={saveFamilyPrices.bind(null, id)} submitLabel="Enregistrer les tarifs" keepsValues>
            <FamilyRateFields rate={familyRate} />
          </AdminForm>
          <p className="mt-4 text-sm"><Link href="/admin/samedis" className="underline">Choisir les samedis</Link></p>
        </Card>
      ) : (
        <Card title="Prix et durées">
          {tooLong.length > 0 && (
            <p className="mb-4 rounded-md border border-red-800 bg-red-50 p-3 text-red-900">
              Trop long pour les horaires d&apos;ouverture, donc jamais réservable : {tooLong.map(formatDuration).join(", ")}.
            </p>
          )}
          <AdminForm action={saveActivityRates.bind(null, id)} submitLabel="Enregistrer les tarifs" keepsValues>
            <RatesEditor rates={activity.rates} isPackage={activity.isPackage} maxDuration={MAX_DURATION_MINUTES} />
          </AdminForm>
        </Card>
      )}

      {isInvoiced(activity.audience) ? (
        <Card title="Règles pour les groupes d'enfants">
          <AdminForm action={saveActivityGroupRules.bind(null, id)} submitLabel="Enregistrer les règles" keepsValues>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Réserver au plus tard (jours avant)" name="noticeDays" type="number" min={0} max={60} defaultValue={Math.round((activity.minNoticeHours ?? 0) / 24)} required />
              <Field label="Enfants par accompagnant (vide : un seul suffit)" name="childrenPerAdult" type="number" min={1} max={99} defaultValue={activity.adultRule.childrenPerAdult ?? ""} />
            </div>
            <p className="text-sm">Le nombre maximal d&apos;enfants en ligne se règle dans les tarifs, avec « Enfants au maximum ».</p>
          </AdminForm>
        </Card>
      ) : (
        <Card title="Âges acceptés">
          <AdminForm action={saveActivityAges.bind(null, id)} submitLabel="Enregistrer les âges" keepsValues>
            <p className="text-sm">Une tranche décochée n&apos;apparaît plus dans la réservation en ligne de cette activité. Les moins de 1 an ne sont jamais demandés : cette case change seulement le texte de la page.</p>
            <div className="space-y-2">
              {(await listAgeBands(getPool())).map((band) => (
                <Checkbox key={band.code} name={`age-${band.code}`} isChecked={!activity.excludedAges.includes(band.code)}>
                  {band.label} ({band.ages})
                </Checkbox>
              ))}
            </div>
            <div className="max-w-xs">
              <Field label="Déconseillé avant (âge, facultatif)" name="advisedAge" type="number" min={1} max={99} defaultValue={activity.advisedAge ?? ""} />
            </div>
            <p className="text-sm">L&apos;âge conseillé affiche un avertissement, mais ne bloque pas la réservation.</p>
          </AdminForm>
        </Card>
      )}

      {!activity.isSession && (
        <Card title="Horaires">
          <AdminForm action={saveActivityHours.bind(null, id)} submitLabel="Enregistrer les horaires" keepsValues>
            <div className="group space-y-4">
              <Checkbox name="hasOwnHours" isChecked={hasOwnHours}>
                Cette activité a ses propres horaires, à la place des horaires habituels de la ferme
              </Checkbox>
              <div className="hidden group-has-[[name=hasOwnHours]:checked]:block">
                <WeekFields week={week} />
              </div>
            </div>
          </AdminForm>
        </Card>
      )}

      {!isInvoiced(activity.audience) && (
        <Card title="Adultes obligatoires">
          <AdminForm action={saveActivityAdults.bind(null, id)} submitLabel="Enregistrer la règle" keepsValues>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Enfants par adulte (vide : aucun adulte exigé)" name="childrenPerAdult" type="number" min={1} max={99} defaultValue={activity.adultRule.childrenPerAdult ?? ""} />
              <Field label="Enfants pris en charge par la ferme" name="guidedChildren" type="number" min={0} max={99} defaultValue={activity.adultRule.guidedChildren} required />
            </div>
            <p className="text-sm">
              Par exemple, avec 1 enfant par adulte et 1 enfant pris en charge par la ferme, 4 enfants demandent 3 adultes. Les moins
              de 18 ans comptent comme enfants. Le prix ne change pas : un adulte en plus du forfait paie le supplément.
            </p>
            <TextArea label="Information sur le groupe, par exemple les tournus (facultatif)" name="groupNote" rows={3} defaultValue={activity.groupNote} maxLength={500} />
          </AdminForm>
        </Card>
      )}

      <Card title="Programme au choix">
        <AdminForm action={saveActivityOptions.bind(null, id)} submitLabel="Enregistrer le programme" keepsValues>
          <TextArea label="Un choix par ligne (facultatif)" name="options" rows={5} defaultValue={activity.options.map((option) => option.label).join("\n")} />
          <p className="text-sm">Le client doit en cocher au moins un, sans supplément. Laissez vide si l&apos;activité n&apos;a pas de programme à choisir.</p>
          {hasProgrammes && (
            <p className="text-sm font-bold">Un choix ajouté ou renommé est un nouveau choix : cochez ensuite ses combinaisons ci-dessous, sinon il n&apos;est pas proposé.</p>
          )}
          {activity.options.length > 0 && (
            <p className="text-sm">Un choix renommé perd aussi sa description et sa photo : remettez-les ci-dessous.</p>
          )}
        </AdminForm>
      </Card>

      {activity.options.length > 0 && (
        <Card title="Description des choix">
          <p className="text-sm">
            Ces détails s&apos;ouvrent avec le bouton « i » à côté du choix, pendant la réservation. Sans description, le bouton n&apos;apparaît pas.
          </p>
          <div className="mt-4 divide-y divide-bark/30 border-y border-bark/30">
            {activity.options.map((option) => (
              <details key={option.id}>
                <summary className="cursor-pointer py-3 font-bold">
                  {option.label}
                  {!option.details && <span className="font-normal"> (sans description)</span>}
                </summary>
                <div className="space-y-6 pb-6 pt-2">
                  <AdminForm action={saveOptionText.bind(null, id, option.id)} submitLabel="Enregistrer la description" keepsValues>
                    <TextArea label="Description" name="details" rows={5} maxLength={MAX_DETAILS_LENGTH} defaultValue={option.details ?? ""} />
                  </AdminForm>
                  <div className="flex flex-wrap items-start gap-6">
                    {option.photoUrl && (
                      <div className="space-y-4 text-center">
                        <Image src={option.photoUrl} alt="Photo actuelle" width={240} height={160} className="h-32 w-48 rounded-md object-cover" />
                        <AdminForm action={removeOptionPhoto.bind(null, id, option.id)} submitLabel="Retirer la photo" confirmation="Retirer la photo de ce choix ?" isDiscreet />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 basis-64">
                      <AdminForm action={uploadOptionPhoto.bind(null, id, option.id)} submitLabel="Envoyer la photo">
                        <PhotoInput maxBytes={MAX_PHOTO_BYTES} />
                      </AdminForm>
                    </div>
                  </div>
                </div>
              </details>
            ))}
          </div>
        </Card>
      )}

      {hasProgrammes && (
        <Card title="Combinaisons par durée">
          <AdminForm
            // New choices or durations start again with fresh boxes
            key={[...activity.options.map((option) => option.id), ...activity.formulas.map((formula) => `d${formula.durationMinutes}`)].join()}
            action={saveActivityProgrammes.bind(null, id, activity.formulas.map((formula) => formula.durationMinutes))}
            submitLabel="Enregistrer les combinaisons"
            keepsValues
          >
            <ProgrammeGrid formulas={activity.formulas} options={activity.options} />
          </AdminForm>
        </Card>
      )}
    </AdminPage>
  );
}
