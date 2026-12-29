import Link from "next/link";

/**
 * Links to the previous and next pages of a list, hidden when everything fits on one page.
 *
 * Args :
 * path (string): address of the list.
 * filters (Record<string, string>): parameters to keep, the empty ones are left out.
 * page (number): current page.
 * pageCount (number): number of pages.
 *
 * Return :
 * The navigation, or null for a single page (JSX.Element | null)
 */
export function Pagination({ path, filters, page, pageCount }: { path: string; filters: Record<string, string>; page: number; pageCount: number }) {
  if (pageCount === 1) return null;
  const linkTo = (target: number): string =>
    `${path}?${new URLSearchParams([...Object.entries(filters).filter(([, value]) => value), ["page", String(target)]])}`;
  const linkStyle: string = "pressable flex min-h-11 items-center rounded-md border border-bark px-4 text-bark hover:bg-bark hover:text-white";
  return (
    <nav aria-label="Pages" className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
      <span className="justify-self-start">{page > 1 && <Link href={linkTo(page - 1)} className={linkStyle}>Précédente</Link>}</span>
      <span>Page {page} sur {pageCount}</span>
      <span className="justify-self-end">{page < pageCount && <Link href={linkTo(page + 1)} className={linkStyle}>Suivante</Link>}</span>
    </nav>
  );
}
