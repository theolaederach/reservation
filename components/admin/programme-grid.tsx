import { Checkbox, Field, TextArea } from "@/components/admin/fields";
import { arePaired, MAX_REQUIRED_OPTIONS } from "@/lib/booking/programmes";
import type { Formula } from "@/lib/booking/programmes";
import type { ActivityOption } from "@/lib/content/activities";
import { formatDuration } from "@/lib/format";

/**
 * Table of the choices that fit together in one duration.
 *
 * Args :
 * formula (Formula): formula to edit.
 * options (ActivityOption[]): programme choices of the activity.
 *
 * Return :
 * The table (JSX.Element)
 */
function PairTable({ formula, options }: { formula: Formula; options: ActivityOption[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="text-sm">
        <thead>
          <tr>
            <th scope="col" className="py-1 pr-3 text-left">Activité</th>
            {options.map((option, index) => (
              <th key={option.id} scope="col" title={option.label} className="px-2 py-1">{index + 1}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {options.map((row, rowIndex) => (
            <tr key={row.id} className="border-t border-bark/20">
              <th scope="row" className="min-w-44 py-1.5 pr-3 text-left font-normal">{rowIndex + 1}. {row.label}</th>
              {options.map((column, columnIndex) => (
                <td key={column.id} className={`px-2 text-center ${rowIndex === columnIndex ? "bg-meadow-light" : ""}`}>
                  {/* A pair has no order, so half of the table is enough */}
                  {columnIndex <= rowIndex && (
                    <input
                      type="checkbox"
                      name={`pair-${formula.durationMinutes}`}
                      value={`${column.id}-${row.id}`}
                      defaultChecked={arePaired(formula, row.id, column.id)}
                      aria-label={rowIndex === columnIndex ? `${row.label}, seule` : `${column.label} avec ${row.label}`}
                      className="size-4 accent-bark"
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Fields of the programmes allowed in each duration, with their text and gift.
 *
 * Args :
 * formulas (Formula[]): one formula per duration of the activity.
 * options (ActivityOption[]): programme choices of the activity.
 *
 * Return :
 * The fields (JSX.Element)
 */
export function ProgrammeGrid({ formulas, options }: { formulas: Formula[]; options: ActivityOption[] }) {
  return (
    <div className="space-y-8">
      <p className="text-sm">
        Cochez les activités qui vont ensemble. Une case verte signifie que l&apos;activité remplit toute la durée à elle seule. Une
        activité sans aucune case cochée n&apos;est pas proposée pour cette durée.
      </p>
      {formulas.map((formula) => (
        <fieldset key={formula.durationMinutes} className="space-y-3 border-t border-bark/30 pt-4">
          <legend className="pr-3 font-bold">{formatDuration(formula.durationMinutes)}</legend>
          <div className="max-w-sm">
            <Field
              label="Activités par programme (vide : choix libre, sans grille)"
              name={`required-${formula.durationMinutes}`}
              type="number"
              min={1}
              max={MAX_REQUIRED_OPTIONS}
              defaultValue={formula.requiredOptions ?? ""}
            />
          </div>
          <PairTable formula={formula} options={options} />
          <TextArea label="Ce que la formule comprend (facultatif)" name={`info-${formula.durationMinutes}`} rows={2} maxLength={300} defaultValue={formula.info ?? ""} />
          <Checkbox name={`gift-${formula.durationMinutes}`} isChecked={formula.offersGift}>
            Chaque enfant repart avec un pot de miel de 250 ml
          </Checkbox>
        </fieldset>
      ))}
      <fieldset className="space-y-2 border-t border-bark/30 pt-4">
        <legend className="pr-3 font-bold">Compte pour 2 activités</legend>
        <p className="text-sm">Une longue activité prend deux places dans le programme, quelle que soit la durée.</p>
        {options.map((option) => (
          <Checkbox key={option.id} name={`double-${option.id}`} isChecked={formulas.some((formula) => formula.doubleIds.includes(option.id))}>
            {option.label}
          </Checkbox>
        ))}
      </fieldset>
      <fieldset className="space-y-2 border-t border-bark/30 pt-4">
        <legend className="pr-3 font-bold">Uniquement le soir</legend>
        <p className="text-sm">Avec ces activités, la réservation doit se terminer à la fermeture de la ferme, à 17h ou plus tard.</p>
        {options.map((option) => (
          <Checkbox key={option.id} name={`closing-${option.id}`} isChecked={option.endsAtClosing}>{option.label}</Checkbox>
        ))}
      </fieldset>
    </div>
  );
}
