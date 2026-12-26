import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage } from "node:http";
import { logger } from "../lib/logger.ts";

type FakePayment = {
  id: string;
  status: string;
  amount: { currency: string; value: string };
  description: string;
  redirectUrl: string;
  webhookUrl?: string;
  refundedCents: number;
};

const PORT = Number(process.env.FAKE_MOLLIE_PORT ?? 4010);
const BASE = `http://127.0.0.1:${PORT}`;
const CHOICES: [string, string][] = [["paid", "Payer"], ["failed", "Refuser"], ["canceled", "Annuler"], ["expired", "Expirer"]];
const payments: Map<string, FakePayment> = new Map();

/**
 * Read the body of a request.
 *
 * Args :
 * request (IncomingMessage): received request.
 *
 * Return :
 * The body (Promise<string>)
 */
async function readBody(request: IncomingMessage): Promise<string> {
  let body: string = "";
  for await (const chunk of request) body += chunk;
  return body;
}

/**
 * Build the address of the payment page, on the same host as the site.
 *
 * Args :
 * payment (FakePayment): stored payment.
 *
 * Return :
 * The complete address (string)
 */
function checkoutUrl(payment: FakePayment): string {
  // Another device cannot open 127.0.0.1, but it can reach the host of the site
  return `http://${new URL(payment.redirectUrl).hostname}:${PORT}/checkout/${payment.id}`;
}

/**
 * Describe a payment like the real API, limited to the fields used by the site.
 *
 * Args :
 * payment (FakePayment): stored payment.
 *
 * Return :
 * The API answer (object)
 */
function toApi(payment: FakePayment): object {
  const { id, status, amount, description } = payment;
  return {
    resource: "payment", id, mode: "test", status, amount, description,
    amountRefunded: { currency: "CHF", value: (payment.refundedCents / 100).toFixed(2) },
    _links: status === "open" ? { checkout: { href: checkoutUrl(payment), type: "text/html" } } : {},
  };
}

// Local stand-in for Mollie, for development only: it accepts any test key
createServer(async (request, response) => {
  const path: string = new URL(request.url ?? "/", BASE).pathname;
  const json = (status: number, body: object): void => {
    response.writeHead(status, { "Content-Type": "application/hal+json" }).end(JSON.stringify(body));
  };
  try {
    // Only the site on this computer uses the API, other devices only need the payment page
    if (path.startsWith("/v2/") && request.socket.remoteAddress !== "127.0.0.1") {
      return json(403, { status: 403, detail: "The API only answers this computer" });
    }
    if (path.startsWith("/v2/") && !request.headers.authorization?.startsWith("Bearer test_")) {
      return json(401, { status: 401, detail: "Missing or invalid API key" });
    }
    if (request.method === "POST" && path === "/v2/payments") {
      const body: Omit<FakePayment, "id" | "status" | "refundedCents"> = JSON.parse(await readBody(request));
      if (!/^\d+\.\d{2}$/.test(body.amount?.value) || !body.description || !body.redirectUrl) {
        return json(422, { status: 422, detail: "Invalid payment" });
      }
      const payment: FakePayment = { ...body, id: `tr_${randomBytes(6).toString("hex")}`, status: "open", refundedCents: 0 };
      payments.set(payment.id, payment);
      return json(201, toApi(payment));
    }

    const payment: FakePayment | undefined = payments.get(path.split("/")[path.startsWith("/v2/") ? 3 : 2] ?? "");
    if (!payment) return json(404, { status: 404, detail: "No payment exists with this id" });
    if (request.method === "POST" && path.endsWith("/refunds")) {
      const cents: number = Math.round(Number(JSON.parse(await readBody(request)).amount?.value) * 100);
      const left: number = Math.round(Number(payment.amount.value) * 100) - payment.refundedCents;
      if (payment.status !== "paid" || !(cents > 0) || cents > left) {
        return json(422, { status: 422, detail: "The amount is higher than the maximum" });
      }
      payment.refundedCents += cents;
      logger.info("Refund created", { id: payment.id, cents });
      return json(201, { resource: "refund", id: `re_${randomBytes(4).toString("hex")}`, status: "pending" });
    }
    if (path.startsWith("/v2/")) return json(200, toApi(payment));

    const choice: string | undefined = path.split("/")[3];
    if (request.method === "POST" && choice && CHOICES.some(([status]) => status === choice)) {
      // A final status never changes, as in the real service
      if (payment.status === "open") payment.status = choice;
      if (payment.webhookUrl) {
        const answer: Response = await fetch(payment.webhookUrl, { method: "POST", body: new URLSearchParams({ id: payment.id }) });
        logger.info("Webhook called", { id: payment.id, status: payment.status, answer: answer.status });
      }
      response.writeHead(303, { Location: payment.redirectUrl }).end();
      return;
    }
    const buttons: string = CHOICES.map(
      ([status, label]) => `<form method="post" action="/checkout/${payment.id}/${status}"><button>${label}</button></form>`,
    ).join("");
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(
      `<!doctype html><html lang="fr"><title>Faux Mollie</title><body style="font-family:sans-serif;max-width:30rem;margin:4rem auto">` +
      `<h1>Faux Mollie</h1><p>Montant : ${payment.amount.value} ${payment.amount.currency}</p>` +
      `<div style="display:flex;gap:1rem">${buttons}</div></body></html>`,
    );
  } catch (error) {
    logger.error("Fake Mollie failed", { error });
    if (!response.headersSent) json(500, { status: 500, detail: "Fake server error" });
  }
}).listen(PORT, "0.0.0.0", () => logger.info("Fake Mollie started", { url: BASE }));
