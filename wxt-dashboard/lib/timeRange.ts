import type { DateRange } from '@/lib/filters';

export type RangeKey = 'all' | '1h' | 'today' | '7d' | '30d' | 'custom';

export const RANGE_OPTIONS: { value: RangeKey; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: '1h', label: 'Last hour' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom' },
];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// Resolve a range selection into concrete epoch-ms bounds, or `undefined` for
// "no restriction". Quick-picks are open-ended on the upper bound (to: null) so
// that rows arriving live via realtime still fall inside e.g. "Last hour".
export function computeRange(
  key: RangeKey,
  customFrom: string,
  customTo: string,
  now: number = Date.now()
): DateRange | undefined {
  switch (key) {
    case 'all':
      return undefined;
    case '1h':
      return { from: now - HOUR, to: null };
    case '7d':
      return { from: now - 7 * DAY, to: null };
    case '30d':
      return { from: now - 30 * DAY, to: null };
    case 'today': {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      return { from: start.getTime(), to: null };
    }
    case 'custom': {
      const from = customFrom ? new Date(`${customFrom}T00:00:00`).getTime() : null;
      const to = customTo ? new Date(`${customTo}T23:59:59.999`).getTime() : null;
      if (from === null && to === null) return undefined;
      return { from, to };
    }
  }
}

// Whether a selection actually restricts anything (custom with no dates does not).
export function isRangeActive(key: RangeKey, customFrom: string, customTo: string): boolean {
  return computeRange(key, customFrom, customTo) !== undefined;
}

// Short human label for the active-filter summary line.
export function rangeLabel(key: RangeKey, customFrom: string, customTo: string): string {
  if (key === 'custom') {
    if (customFrom && customTo) return `${customFrom} → ${customTo}`;
    if (customFrom) return `From ${customFrom}`;
    if (customTo) return `Until ${customTo}`;
    return 'Custom';
  }
  return RANGE_OPTIONS.find((o) => o.value === key)?.label ?? 'All time';
}
