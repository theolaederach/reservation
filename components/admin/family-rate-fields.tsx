import { Field } from "@/components/admin/fields";
import type { FamilyRate } from "@/lib/admin/sessions";

/**
 * Prices and limits of the activity shared by several families.
 *
 * Args :
 * rate (FamilyRate): current prices and limits.
 *
 * Return :
 * The fields (JSX.Element)
 */
export function FamilyRateFields({ rate }: { rate: FamilyRate }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="1er et 2e enfant, chacun (CHF)" name="child" inputMode="decimal" defaultValue={rate.childCents / 100} required />
        <Field label="3e enfant (CHF)" name="thirdChild" inputMode="decimal" defaultValue={rate.thirdChildCents / 100} required />
        <Field label="4e enfant et suivants (CHF)" name="nextChild" inputMode="decimal" defaultValue={rate.nextChildCents / 100} required />
        <Field label="Adulte payant (CHF)" name="adult" inputMode="decimal" defaultValue={rate.adultCents / 100} required />
        <Field label="Adultes gratuits par famille" name="freeAdults" type="number" min={0} max={99} defaultValue={rate.freeAdults} required />
        <Field label="Payants au maximum par groupe" name="maxPayers" type="number" min={1} max={99} defaultValue={rate.maxPayers} required />
        <Field label="Places par samedi" name="capacity" type="number" min={1} max={999} defaultValue={rate.capacity} required />
      </div>
      <p className="text-sm">
        Les adultes sont gratuits seulement avec au moins un enfant de 1 an ou plus, mais ils prennent une place. Les enfants
        de moins de 1 an ne paient pas et ne prennent pas de place.
      </p>
    </>
  );
}
