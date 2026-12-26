/**
 * Prepare the server once, before it answers requests.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { setDefaultAutoSelectFamilyAttemptTimeout } = await import("node:net");
  // Node.js gives up a connection after 250 ms, too short for the farm's main site
  setDefaultAutoSelectFamilyAttemptTimeout(3000);
}
