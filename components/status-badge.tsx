import type { Tone } from "@/lib/tone";

// The edge and the pale background make a line easy to spot in a list
export const LINE_STYLES: Record<Tone, string> = {
  good: "border-green-700 bg-green-50 hover:bg-green-100",
  waiting: "border-amber-500 bg-amber-50 hover:bg-amber-100",
  action: "border-blue-700 bg-blue-50 hover:bg-blue-100",
  bad: "border-red-700 bg-red-50 hover:bg-red-100",
  muted: "border-neutral-400 bg-neutral-100 text-neutral-700 hover:bg-neutral-200",
};

const BADGE_STYLES: Record<Tone, string> = {
  good: "bg-green-800 text-white",
  waiting: "bg-amber-300 text-black",
  action: "bg-blue-800 text-white",
  bad: "bg-red-800 text-white",
  muted: "bg-neutral-600 text-white",
};

/**
 * Coloured label of a state. The text stays, so the colour is never the only clue.
 *
 * Args :
 * tone (Tone): meaning of the state.
 * label (string): name of the state.
 *
 * Return :
 * The label (JSX.Element)
 */
export function StatusBadge({ tone, label }: { tone: Tone; label: string }) {
  return <strong className={`inline-block rounded px-2 py-0.5 text-sm ${BADGE_STYLES[tone]}`}>{label}</strong>;
}
