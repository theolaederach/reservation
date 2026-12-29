import { connection } from "next/server";
import { isTestMode } from "@/lib/payments/mollie";

/**
 * Reminder that payments are simulated.
 *
 * Return :
 * The banner, or nothing in live mode (Promise<JSX.Element | null>)
 */
export async function TestBanner() {
  // Read the key at each visit, not when the site was built
  await connection();
  if (!isTestMode()) return null;
  return (
    <p role="status" className="print:hidden relative z-20 bg-yellow-300 px-4 py-2 text-center text-sm font-bold text-black">
      Mode test : les paiements sont simulés, aucun montant n&apos;est débité.
    </p>
  );
}
