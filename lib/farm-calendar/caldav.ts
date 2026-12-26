export type CalendarClient = {
  put: (name: string, ics: string) => Promise<void>;
  remove: (name: string) => Promise<void>;
};

/**
 * Prepare the access to the farm's online calendar, such as Infomaniak Calendar.
 *
 * Args :
 * env (object): environment variables.
 *
 * Return :
 * The client, or null when no calendar is configured (CalendarClient | null)
 */
export function createCalendarClient(env: Record<string, string | undefined>): CalendarClient | null {
  const { CALDAV_URL: address, CALDAV_USER: user, CALDAV_PASSWORD: password } = env;
  if (!address && !user && !password) return null;
  if (!address || !user || !password) throw new Error("CALDAV_URL, CALDAV_USER and CALDAV_PASSWORD must be set together");
  const base = new URL(address.endsWith("/") ? address : `${address}/`);
  // The password must never cross the network without encryption
  if (base.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(base.hostname)) {
    throw new Error("CALDAV_URL must use https");
  }
  const authorization: string = `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;

  /**
   * Call the calendar server.
   *
   * Args :
   * method (string): HTTP method.
   * name (string): file name of the event.
   * accepted (number[]): error statuses that count as a success.
   * body (string | undefined): content of the event.
   *
   * Return :
   * Nothing, or an error when the server refuses (Promise<void>)
   */
  async function call(method: string, name: string, accepted: number[], body?: string): Promise<void> {
    const response: Response = await fetch(new URL(encodeURIComponent(name), base), {
      method,
      headers: { Authorization: authorization, ...(body ? { "Content-Type": "text/calendar; charset=utf-8" } : {}) },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    // Free the connection, the content is not needed
    await response.body?.cancel();
    if (!response.ok && !accepted.includes(response.status)) {
      throw new Error(`The calendar server answered ${response.status} to ${method}`);
    }
  }

  return {
    put: (name, ics) => call("PUT", name, [], ics),
    // An event already deleted by hand is not a problem
    remove: (name) => call("DELETE", name, [404, 410]),
  };
}
