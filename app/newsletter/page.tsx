import type { Metadata } from "next";
import { connection } from "next/server";
import { changeSubscription } from "@/app/newsletter/actions";
import { signOut } from "@/app/reservation/verification-actions";
import { LoginForm } from "@/components/login-form";
import type { Customer } from "@/lib/auth/sessions";
import { getPool } from "@/lib/db/pool";
import { isSubscribed } from "@/lib/newsletter/subscription";
import { getCurrentCustomer } from "@/lib/session-cookie";

export const instant = false;
export const metadata: Metadata = { title: "Newsletter", description: "Recevez les nouvelles de la Ferme Les Biolles par courriel." };

/**
 * Newsletter choice of a customer: login, then one button.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function NewsletterPage() {
  await connection();
  const customer: Customer | null = await getCurrentCustomer();
  const isOn: boolean = customer !== null && (await isSubscribed(getPool(), customer.id));

  return (
    <div className="mx-auto max-w-md px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">Newsletter</h1>
      <div className="mt-6 space-y-5 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        {customer ? (
          <>
            <p role="status">
              La newsletter est <strong>{isOn ? "activée" : "désactivée"}</strong> pour <span className="break-all">{customer.email}</span>.
            </p>
            <form action={changeSubscription.bind(null, !isOn)}>
              <button type="submit" className="w-full pressable rounded-md bg-bark px-6 py-3.5 text-lg text-white hover:bg-bark-dark">
                {isOn ? "Désactiver la newsletter" : "Activer la newsletter"}
              </button>
            </form>
            <form action={signOut}>
              <button type="submit" className="underline">Se déconnecter</button>
            </form>
          </>
        ) : (
          <>
            <p>Connectez-vous avec votre adresse courriel pour activer ou désactiver la newsletter de la ferme.</p>
            <LoginForm nextId={null} isForNewsletter />
          </>
        )}
      </div>
    </div>
  );
}
