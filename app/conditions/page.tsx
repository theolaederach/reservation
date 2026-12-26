import type { Metadata } from "next";
import { FARM } from "@/lib/farm";

export const metadata: Metadata = { title: "Conditions et confidentialité", robots: { index: false } };

/**
 * Placeholder until the farm validates docs/legal.md.
 *
 * Return :
 * The page (JSX.Element)
 */
export default function ConditionsPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="text-4xl font-semibold text-bark-dark">Conditions et confidentialité</h1>
      <p className="mt-6 rounded-lg bg-white p-6 shadow-xl">
        Site en développement : ces textes sont en cours de validation par la ferme. Pour toute question, écrivez à{" "}
        <a className="underline" href={`mailto:${FARM.email}`}>{FARM.email}</a>.
      </p>
    </div>
  );
}
