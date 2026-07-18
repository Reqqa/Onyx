// Sort helpers applied AFTER filtering, before the load-more slice. Kept
// separate from lib/filters.ts (whose matching logic must not change).

export type SortMode = 'newest' | 'risk';

const RISK_RANK: Record<string, number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

// Highest severity first. Array.prototype.sort is stable (ES2019+), so rows of
// equal severity keep their incoming order — and the source arrays are already
// newest-first — which gives the required "ties broken by newest first".
export function sortByRiskDesc<T>(rows: T[], getRisk: (row: T) => string): T[] {
  return [...rows].sort((a, b) => (RISK_RANK[getRisk(b)] ?? 0) - (RISK_RANK[getRisk(a)] ?? 0));
}
