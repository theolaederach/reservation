/**
 * Open a page with a full load, in place of the current one.
 *
 * The router keeps the pages already visited, with their redirects. A visitor sent to a login page
 * would be sent there again after the login, so the browser must ask the server for the page.
 *
 * Args :
 * path (string): path of the page.
 *
 * Return :
 * Nothing (void)
 */
export function openFreshPage(path: string): void {
  window.location.replace(path);
}
