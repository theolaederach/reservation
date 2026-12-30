/** Size of the drawing, in its own units. It can be stretched freely. */
export const WAVE = { width: 1600, height: 470 } as const;

// Edges of the wave, measured on the farm's paper vouchers. The green area continues down to the bottom
const SUN_TOP = "M0 379C267 393 533 382 800 335C1067 288 1333 219 1600 0";
const LINE_TOP = "M0 450C267 458 533 447 800 404C1067 361 1333 298 1600 131";
const MEADOW_TOP = "M0 455C267 463 533 453 800 412C1067 371 1333 307 1600 146";
const DOWN_TO_BOTTOM = `V${WAVE.height}H0Z`;

/** Areas of the wave, to paint in this order: each one covers the bottom of the previous one. */
export const WAVE_PATHS = {
  sun: SUN_TOP + DOWN_TO_BOTTOM,
  line: LINE_TOP + DOWN_TO_BOTTOM,
  meadow: MEADOW_TOP + DOWN_TO_BOTTOM,
} as const;
