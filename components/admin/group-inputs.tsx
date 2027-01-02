import { Checkbox, Field, TextArea } from "@/components/admin/fields";
import { GRADES } from "@/lib/booking/groups";

/**
 * Fields of the panel about the organisation of a school or a childcare group.
 *
 * Return :
 * The fields (JSX.Element)
 */
export function GroupInputs() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Établissement" name="organisation" maxLength={70} />
        <Field label="Rue et numéro" name="street" maxLength={70} />
        <Field label="NPA" name="postalCode" inputMode="numeric" maxLength={4} />
        <Field label="Localité" name="city" maxLength={35} />
        <Field label="Référence sur la facture (facultatif)" name="reference" maxLength={60} />
      </div>
      <fieldset>
        <legend className="text-sm font-bold">Degrés (école seulement)</legend>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {GRADES.map((grade) => (
            <label key={grade} className="flex items-center gap-1">
              <input type="checkbox" name="grades" value={grade} className="size-4 accent-bark" />{grade}
            </label>
          ))}
        </div>
      </fieldset>
      <Checkbox name="support">
        École soutenue par L&apos;école à la ferme : la classe paie le prix réduit, et la feuille de préparation part tout de suite
      </Checkbox>
      <TextArea
        label="Programme imprimé sur la feuille, une étape par ligne (vide : seulement l'accueil)"
        name="programme"
        rows={4}
        maxLength={1000}
      />
    </div>
  );
}
