import type { PromptInterception, PrivacyBreachLog } from '@/lib/types';

// Inclusive epoch-ms bounds; `null` on either side means unbounded on that side.
export type DateRange = { from: number | null; to: number | null };

export type InterceptionFilters = { query: string; risk: string; action: string; range?: DateRange };
export type BreachFilters = { query: string; status: string; risk: string; range?: DateRange };

// Pure, in-memory filters applied over the already-loaded arrays. Search is
// case-insensitive substring; each dimension defaults to 'all' (no constraint);
// an optional date range composes with everything else (AND).
// Kept dependency-free so it can be unit-tested in isolation.

function inRange(iso: string, range?: DateRange): boolean {
  if (!range) return true;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  if (range.from !== null && t < range.from) return false;
  if (range.to !== null && t > range.to) return false;
  return true;
}

export function filterInterceptions(
  rows: PromptInterception[],
  { query, risk, action, range }: InterceptionFilters
): PromptInterception[] {
  const q = query.trim().toLowerCase();
  return rows.filter((log) => {
    if (!inRange(log.created_at, range)) return false;
    if (risk !== 'all' && log.risk_classification !== risk) return false;
    if (action !== 'all') {
      const current = log.user_action ?? 'pending';
      if (current !== action) return false;
    }
    if (q) {
      const haystack = [log.user_id, log.source_tool, log.file_names?.join(' '), log.prompt_excerpt]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function filterBreaches(
  rows: PrivacyBreachLog[],
  { query, status, risk, range }: BreachFilters
): PrivacyBreachLog[] {
  const q = query.trim().toLowerCase();
  return rows.filter((log) => {
    if (!inRange(log.timestamp, range)) return false;
    if (status !== 'all' && log.status !== status) return false;
    if (risk !== 'all' && log.risk_score !== risk) return false;
    if (q) {
      const haystack = [log.file_name, log.destination]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}
