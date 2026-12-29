// Straight bands, because many mail apps do not show curves. The space keeps empty blocks visible in Outlook
const STRIPES: [color: string, height: number][] = [["#f0f213", 10], ["#ffffff", 2], ["#a3d252", 16]];

/** Yellow, white and green bands of the farm, for the top of an HTML email. */
export const MAIL_BAND: string = STRIPES
  .map(([color, height]) => `<div style="background:${color};height:${height}px;line-height:${height}px;font-size:1px">&nbsp;</div>`)
  .join("");
