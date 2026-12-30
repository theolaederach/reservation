import { FormField, INPUT_STYLE } from "@/components/form-field";
import { GRADES } from "@/lib/booking/groups";
import type { Audience, GroupDetails, GroupErrors } from "@/lib/booking/groups";

type TextName = Exclude<keyof GroupDetails, "grades">;

/**
 * Fields about a school or a childcare group: name, address of the invoice and school years.
 *
 * Args :
 * audience (Audience): audience of the activity.
 * values (GroupDetails): values already known.
 * errors (GroupErrors): problems to show.
 *
 * Return :
 * The fields (JSX.Element)
 */
export function GroupFields({ audience, values, errors }: { audience: Audience; values: GroupDetails; errors: GroupErrors }) {
  const input = (name: TextName, label: string, maxLength: number, autoComplete: string, inputMode?: "numeric") => (
    <FormField id={name} label={label} error={errors[name]}>
      <input
        id={name}
        name={name}
        maxLength={maxLength}
        autoComplete={autoComplete}
        inputMode={inputMode}
        defaultValue={values[name]}
        className={INPUT_STYLE}
        {...(errors[name] ? { "aria-invalid": true, "aria-describedby": `${name}-error` } : {})}
      />
    </FormField>
  );
  const chosen: string[] = values.grades.split(", ");

  return (
    <div className="space-y-5">
      {input("organisation", audience === "school" ? "École ou établissement" : "Garderie, association ou commune", 70, "organization")}
      {audience === "school" && (
        <fieldset aria-describedby={errors.grades ? "grades-error" : undefined}>
          <legend className="font-bold">Degrés de la classe</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {GRADES.map((grade) => (
              <label key={grade} className="pressable cursor-pointer rounded-md border border-bark px-3 py-2 has-checked:bg-bark has-checked:text-white">
                <input type="checkbox" name="grades" value={grade} defaultChecked={chosen.includes(grade)} className="mr-2 accent-meadow" />
                {grade}
              </label>
            ))}
          </div>
          {errors.grades && <p id="grades-error" className="mt-1 text-sm text-red-900">{errors.grades}</p>}
        </fieldset>
      )}
      {input("street", "Adresse de facturation : rue et numéro", 70, "address-line1")}
      <div className="grid gap-5 sm:grid-cols-[8rem_1fr]">
        {input("postalCode", "NPA", 4, "postal-code", "numeric")}
        {input("city", "Localité", 35, "address-level2")}
      </div>
      {input("reference", "Référence sur la facture (facultatif)", 60, "off")}
    </div>
  );
}
