import type { Metadata } from "next";
import Link from "next/link";
import { FARM } from "@/lib/farm";

export const metadata: Metadata = { title: "Candidature envoyée", robots: { index: false } };

/**
 * Page shown after an application.
 *
 * Return :
 * The page (JSX.Element)
 */
export default function ThankYouPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 pt-10">
      <h1 className="text-4xl text-bark-dark sm:text-5xl">Merci !</h1>
      <div className="mt-6 space-y-4 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        <p className="text-lg font-bold">Votre candidature a bien été transmise à la ferme.</p>
        <p>Nous l&apos;examinerons avec attention et vous recontacterons dans les meilleurs délais, par courriel ou par téléphone.</p>
        <p>
          Des questions ? Contactez Alexandra au <a className="underline" href={FARM.phoneLink}>{FARM.phone}</a> ou à{" "}
          <a className="underline" href={`mailto:${FARM.email}`}>{FARM.email}</a>.
        </p>
        <Link href="/" className="pressable inline-block rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">Découvrir les activités</Link>
      </div>
    </div>
  );
}
