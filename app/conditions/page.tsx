import type { Metadata } from "next";
import { FARM } from "@/lib/farm";
import { VALIDITY_YEARS } from "@/lib/vouchers/purchase";

export const metadata: Metadata = { title: "Conditions et confidentialité", robots: { index: false } };

/**
 * Rules of the vouchers, and a placeholder until the farm validates the rest of docs/legal.md.
 *
 * Return :
 * The page (JSX.Element)
 */
export default function ConditionsPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="text-4xl font-semibold text-bark-dark">Conditions et confidentialité</h1>
      <p className="mt-6 rounded-lg bg-white p-6 shadow-xl">
        Site en développement : les autres textes sont en cours de validation par la ferme. Pour toute question, écrivez à{" "}
        <a className="underline" href={`mailto:${FARM.email}`}>{FARM.email}</a>.
      </p>
      <section id="bons" className="mt-6 rounded-lg bg-white p-6 shadow-xl">
        <h2 className="text-2xl font-semibold">Bons</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5">
          <li>Un bon est valable {VALIDITY_YEARS} ans dès son achat. L&apos;activité doit avoir lieu avant cette échéance.</li>
          <li>Un bon s&apos;utilise en une seule fois, pour une seule réservation. Si l&apos;activité choisie coûte moins que le bon, la différence n&apos;est pas rendue.</li>
          <li>Il est possible d&apos;ajouter des personnes ou du temps lors de la réservation, en payant la différence.</li>
          <li><strong>Les bons ne sont pas remboursés.</strong></li>
          <li>
            L&apos;activité peut être changée jusqu&apos;au jour même, si la nouvelle activité a la même valeur que le bon et selon
            les disponibilités. Il faut prévenir la ferme avant la visite, par courriel ou par message ({FARM.phone}).
          </li>
          <li>Le code donne droit au bon : la première personne qui le saisit peut l&apos;utiliser. Gardez-le en lieu sûr.</li>
        </ul>
      </section>
    </div>
  );
}
