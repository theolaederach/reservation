export const PAGE_SIZE = 20;

export type ListPage<T> = {
  lines: T[];
  // Number of lines on every page together
  total: number;
  // Starts at 1
  page: number;
  pageCount: number;
};

/**
 * Read the page number of an address.
 *
 * Args :
 * value (unknown): value of the "page" parameter, which can be anything.
 *
 * Return :
 * The page, 1 when the value is not valid (number)
 */
export function readPageNumber(value: unknown): number {
  return typeof value === "string" && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;
}

/**
 * Find which lines a page contains. A page after the last one becomes the last one.
 *
 * Args :
 * total (number): number of lines in the list.
 * wantedPage (number): page asked by the admin.
 *
 * Return :
 * The page, the number of pages and the lines to skip (object)
 */
export function locatePage(total: number, wantedPage: number): { page: number; pageCount: number; offset: number } {
  const pageCount: number = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page: number = Math.min(Math.max(1, wantedPage), pageCount);
  return { page, pageCount, offset: (page - 1) * PAGE_SIZE };
}
