import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { confirmUnsubscribe } from "@/app/newsletter/actions";
import { readUnsubscribeLink } from "@/lib/newsletter/subscription";

export const instant = false;
export const metadata: Metadata = { title: "Désinscription", robots: { index: false } };

/**
 * Confirmation of the unsubscribe link. Opening it changes nothing, because some antivirus tools open every link.
 *
 * Args :
 * searchParams (Promise): signed parameters of the link.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function UnsubscribePage({ searchParams }: PageProps<"/newsletter/desinscription">) {
  await connection();
  const { u, s, fait } = await searchParams;
  const isValid: boolean = readUnsubscribeLink(u, s) !== null;

  return (
    <div className="mx-auto max-w-md px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">Désinscription</h1>
      <div className="mt-6 space-y-5 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        {fait === "1" ? (
          <p role="status">C&apos;est fait : vous ne recevrez plus la newsletter. Les courriels sur vos réservations continuent.</p>
        ) : isValid ? (
          <form action={confirmUnsubscribe} className="space-y-5">
            <input type="hidden" name="u" value={String(u)} />
            <input type="hidden" name="s" value={String(s)} />
            <p>Voulez-vous ne plus recevoir la newsletter de la ferme ?</p>
            <button type="submit" className="w-full pressable rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark">Me désinscrire</button>
          </form>
        ) : (
          <p>
            Ce lien est incomplet. Vous pouvez <Link href="/newsletter" className="font-bold underline">gérer votre inscription</Link> avec
            votre adresse courriel.
          </p>
        )}
      </div>
    </div>
  );
}
