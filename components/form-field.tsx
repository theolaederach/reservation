import type { ReactNode } from "react";

export const INPUT_STYLE = "mt-1 w-full rounded-md border border-bark bg-white px-3 py-2.5 aria-invalid:border-red-800";

/**
 * Label, help and error message around an input.
 *
 * Args :
 * id (string): identifier of the input.
 * label (string): visible name.
 * error (string | undefined): problem to show.
 * children (ReactNode): the input.
 *
 * Return :
 * The field (JSX.Element)
 */
export function FormField({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="font-bold">{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="appear mt-1 text-sm text-red-900">{error}</p>}
    </div>
  );
}
