"use client";

import { FARM } from "@/lib/farm";

/**
 * Page shown when something unexpected fails.
 *
 * Return :
 * The page (JSX.Element)
 */
export default function ErrorPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-24 text-center">
      <h1 className="text-4xl font-semibold text-bark-dark">Le site a rencontré un problème</h1>
      <p className="mt-4">
        Rechargez la page dans quelques instants. Si le problème continue, appelez-nous au {FARM.phone}.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-8 pressable rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark"
      >
        Recharger la page
      </button>
    </div>
  );
}
