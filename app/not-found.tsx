import Link from "next/link";

/**
 * Page shown for an unknown address.
 *
 * Return :
 * The page (JSX.Element)
 */
export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-24 text-center">
      <h1 className="text-4xl font-semibold text-bark-dark">Page introuvable</h1>
      <p className="mt-4">Cette activité n&apos;existe pas ou n&apos;est plus proposée.</p>
      <Link href="/#activites" className="mt-8 inline-block pressable rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
        Voir les activités
      </Link>
    </div>
  );
}
