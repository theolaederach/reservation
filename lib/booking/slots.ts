export type Interval = {
  start: number;
  end: number;
};

export type SlotRules = {
  durationMinutes: number;
  shortestMinutes: number;
  bufferMinutes: number;
  stepMinutes: number;
};

/**
 * Remove busy periods, widened by the preparation buffer, from the opening hours.
 *
 * Args :
 * windows (Interval[]): opening hours in minutes since midnight.
 * busy (Interval[]): booked or blocked periods.
 * bufferMinutes (number): free time required around each busy period.
 *
 * Return :
 * The remaining free periods, in order (Interval[])
 */
export function getFreePeriods(windows: Interval[], busy: Interval[], bufferMinutes: number): Interval[] {
  let free: Interval[] = windows;
  for (const period of busy) {
    const start: number = period.start - bufferMinutes;
    const end: number = period.end + bufferMinutes;
    free = free.flatMap((window) => {
      if (end <= window.start || start >= window.end) return [window];
      // Keep what is left before and after the busy period
      return [
        { start: window.start, end: start },
        { start: end, end: window.end },
      ].filter((part) => part.start < part.end);
    });
  }
  return free.sort((a, b) => a.start - b.start);
}

/**
 * List the start times offered to customers, without creating unusable gaps.
 *
 * A start is offered when the activity touches an edge of the free period, or when
 * both sides keep enough room for the shortest activity and its buffer.
 *
 * Args :
 * windows (Interval[]): opening hours in minutes since midnight.
 * busy (Interval[]): booked or blocked periods.
 * rules (SlotRules): duration, buffer and step to apply.
 *
 * Return :
 * The start times in minutes since midnight, in order (number[])
 */
export function getStartTimes(windows: Interval[], busy: Interval[], rules: SlotRules): number[] {
  const usefulGap: number = rules.shortestMinutes + rules.bufferMinutes;
  const starts: Set<number> = new Set();

  for (const period of getFreePeriods(windows, busy, rules.bufferMinutes)) {
    const lastStart: number = period.end - rules.durationMinutes;
    if (lastStart < period.start) continue;
    // Both edges are always valid and never waste time in the middle
    starts.add(period.start);
    starts.add(lastStart);
    for (let start: number = period.start + rules.stepMinutes; start < lastStart; start += rules.stepMinutes) {
      if (start - period.start >= usefulGap && lastStart - start >= usefulGap) starts.add(start);
    }
  }
  return [...starts].sort((a, b) => a - b);
}
