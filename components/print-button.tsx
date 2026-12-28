"use client";

/**
 * Button that opens the print dialog of the browser.
 *
 * Return :
 * The button (JSX.Element)
 */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="mt-5 rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark print:hidden">
      Imprimer le bon
    </button>
  );
}
