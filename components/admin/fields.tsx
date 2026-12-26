import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";

export const INPUT_STYLE = "mt-1 w-full rounded-md border border-bark/50 bg-white px-3 py-2";

/**
 * Labelled input.
 *
 * Args :
 * label (string): visible label.
 * props (InputHTMLAttributes): attributes of the input.
 *
 * Return :
 * The field (JSX.Element)
 */
export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm font-bold">
      {label}
      <input {...props} className={`${INPUT_STYLE} font-normal`} />
    </label>
  );
}

/**
 * Labelled text with several lines.
 *
 * Args :
 * label (string): visible label.
 * props (TextareaHTMLAttributes): attributes of the text area.
 *
 * Return :
 * The field (JSX.Element)
 */
export function TextArea({ label, ...props }: { label: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <label className="block text-sm font-bold">
      {label}
      <textarea {...props} className={`${INPUT_STYLE} font-normal`} />
    </label>
  );
}

/**
 * Checkbox with its label.
 *
 * Args :
 * name (string): name of the field.
 * isChecked (boolean): initial state.
 * children (ReactNode): label.
 *
 * Return :
 * The checkbox (JSX.Element)
 */
export function Checkbox({ name, isChecked = false, children }: { name: string; isChecked?: boolean; children: ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={isChecked} className="mt-0.5 size-4 accent-bark" />
      <span>{children}</span>
    </label>
  );
}
