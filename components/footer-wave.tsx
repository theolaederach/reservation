import { WAVE, WAVE_PATHS } from "@/lib/wave";

/**
 * Yellow and green wave of the farm, placed right above the footer.
 *
 * Return :
 * The wave (JSX.Element)
 */
export function FooterWave() {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${WAVE.width} ${WAVE.height}`}
      preserveAspectRatio="none"
      className="mt-8 block h-[clamp(7rem,17vw,22rem)] w-full print:hidden"
    >
      <path d={WAVE_PATHS.sun} className="fill-sun" />
      <path d={WAVE_PATHS.line} className="fill-white" />
      <path d={WAVE_PATHS.meadow} className="fill-meadow" />
    </svg>
  );
}
