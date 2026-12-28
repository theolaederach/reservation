import { appUrl } from "../app-url.ts";

export type ProviderPayment = {
  id: string;
  status: string;
  isTest: boolean;
  refundedCents: number;
  checkoutUrl: string | null;
};

export type PaymentRequest = {
  publicId: string;
  // Page of the site that the customer sees after the payment
  returnPath: string;
  amountCents: number;
  description: string;
};

export type PaymentProvider = {
  create: (request: PaymentRequest) => Promise<ProviderPayment>;
  get: (id: string) => Promise<ProviderPayment>;
  refund: (id: string, amountCents: number) => Promise<void>;
};

type MolliePayment = {
  id: string;
  status: string;
  mode: "test" | "live";
  amountRefunded?: { value: string };
  _links: { checkout?: { href: string } };
};

/** Mollie answered and refused, so nothing happened. */
export class PaymentRefusedError extends Error {}

/**
 * Tell whether payments can be made.
 *
 * Return :
 * True when a Mollie key is set (boolean)
 */
export function isPaymentConfigured(): boolean {
  return /^(test|live)_/.test(process.env.MOLLIE_API_KEY ?? "");
}

/**
 * Tell whether payments are simulated.
 *
 * Return :
 * True with a Mollie test key (boolean)
 */
export function isTestMode(): boolean {
  return (process.env.MOLLIE_API_KEY ?? "").startsWith("test_");
}

/**
 * Call the Mollie API.
 *
 * Args :
 * path (string): path after /v2.
 * body (object | undefined): data to send, which makes a POST request.
 *
 * Return :
 * The JSON answer (Promise<unknown>)
 */
async function callMollie(path: string, body?: object): Promise<unknown> {
  if (!isPaymentConfigured()) throw new Error("MOLLIE_API_KEY is not set");
  const base: string = process.env.MOLLIE_API_URL ?? "https://api.mollie.com";
  // A live key must never leave for another server
  if (!isTestMode() && process.env.MOLLIE_API_URL) throw new Error("MOLLIE_API_URL only works with a test key");

  const response: Response = await fetch(`${base}/v2${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${process.env.MOLLIE_API_KEY}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const problem: { detail?: string } = await response.json().catch(() => ({}));
    const message: string = `Mollie answered ${response.status}: ${problem.detail ?? "no detail"}`;
    // After another server error, Mollie may still have done the work
    throw response.status < 500 || response.status === 503 ? new PaymentRefusedError(message) : new Error(message);
  }
  return response.json();
}

/**
 * Keep the useful fields of a Mollie payment.
 *
 * Args :
 * answer (unknown): answer of the payments API.
 *
 * Return :
 * The payment (ProviderPayment)
 */
function toProviderPayment(answer: unknown): ProviderPayment {
  const payment = answer as MolliePayment;
  return {
    id: payment.id,
    status: payment.status,
    isTest: payment.mode === "test",
    refundedCents: Math.round(Number(payment.amountRefunded?.value ?? 0) * 100),
    checkoutUrl: payment._links.checkout?.href ?? null,
  };
}

/**
 * Get the address that Mollie calls when a payment changes.
 *
 * Return :
 * The address, or undefined when Mollie could not reach it (string | undefined)
 */
function webhookUrl(): string | undefined {
  const url: string = appUrl("/api/mollie/webhook");
  const isLocal: boolean = ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  // Mollie refuses local addresses, only the local fake server accepts them
  return isLocal && !process.env.MOLLIE_API_URL ? undefined : url;
}

export const mollie: PaymentProvider = {
  create: async ({ publicId, returnPath, amountCents, description }) =>
    toProviderPayment(await callMollie("/payments", {
      amount: { currency: "CHF", value: (amountCents / 100).toFixed(2) },
      description,
      redirectUrl: appUrl(returnPath),
      webhookUrl: webhookUrl(),
      locale: "fr_FR",
      metadata: { reference: publicId },
    })),
  get: async (id) => toProviderPayment(await callMollie(`/payments/${encodeURIComponent(id)}`)),
  refund: async (id, amountCents) => {
    await callMollie(`/payments/${encodeURIComponent(id)}/refunds`, {
      amount: { currency: "CHF", value: (amountCents / 100).toFixed(2) },
      description: "Remboursement Ferme Les Biolles",
    });
  },
};
