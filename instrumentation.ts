/**
 * Prepare the server once, before it answers requests.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function register(): Promise<void> {
  // Next.js also compiles this file for Edge, where Node.js modules do not exist.
  // Keep the import inside this condition so that build leaves it out.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
