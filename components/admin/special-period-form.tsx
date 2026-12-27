import { savePeriod } from "@/app/admin/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { Checkbox, Field } from "@/components/admin/fields";
import { WeekFields } from "@/components/admin/week-fields";
import type { ActivityLine } from "@/lib/admin/activities";
import type { Interval } from "@/lib/booking/slots";
import type { SpecialPeriod } from "@/lib/booking/special-periods";

/**
 * Form that creates or changes special hours: dates, activities and week.
 *
 * Args :
 * period (SpecialPeriod | undefined): period to change, none for a new one.
 * activities (ActivityLine[]): activities that can be chosen.
 * usualWeek (Interval[][]): usual hours of the farm, used to prefill a new period.
 *
 * Return :
 * The form (JSX.Element)
 */
export function SpecialPeriodForm({
  period,
  activities,
  usualWeek,
}: {
  period?: SpecialPeriod;
  activities: ActivityLine[];
  usualWeek: Interval[][];
}) {
  const chosenIds: number[] | null = period?.activityIds ?? null;
  return (
    <AdminForm
      action={savePeriod.bind(null, period?.id ?? null)}
      submitLabel={period ? "Enregistrer les changements" : "Ajouter ces horaires"}
      keepsValues={period !== undefined}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Premier jour" name="dateFrom" type="date" defaultValue={period?.dateFrom} required />
        <Field label="Dernier jour" name="dateTo" type="date" defaultValue={period?.dateTo} required />
        <Field label="Nom (facultatif)" name="label" maxLength={120} defaultValue={period?.label} placeholder="Horaires d'hiver" />
      </div>
      <div className="group space-y-3">
        <Checkbox name="isLimited" isChecked={chosenIds !== null}>
          Seulement pour certaines activités (sinon, pour toutes)
        </Checkbox>
        <fieldset className="hidden gap-2 pl-6 group-has-[[name=isLimited]:checked]:grid sm:grid-cols-2">
          <legend className="sr-only">Activités concernées</legend>
          {activities.map((activity) => (
            <Checkbox key={activity.id} name={`activity-${activity.id}`} isChecked={chosenIds?.includes(activity.id)}>
              {activity.title}
            </Checkbox>
          ))}
        </fieldset>
      </div>
      <WeekFields week={period?.week ?? usualWeek} />
    </AdminForm>
  );
}
