import { useMemo, useState } from 'react';
import { computeRange, isRangeActive, rangeLabel, type RangeKey } from '@/lib/timeRange';
import type { SortMode } from '@/lib/sort';

// Interception filter state, lifted out of the list so it survives tab switches.
// The list is its only consumer; breaches keep their own local state.
export type InterceptionFilterState = ReturnType<typeof useInterceptionFilters>;

const ACTION_LABELS: Record<string, string> = {
  auto_allowed: 'Auto-Allowed',
  send_anyway: 'Sent Anyway',
  modify: 'Modified',
  cancel: 'Blocked',
  pending: 'Pending',
};

export function useInterceptionFilters() {
  const [query, setQuery] = useState('');
  const [risk, setRisk] = useState('all');
  const [action, setAction] = useState('all');
  const [sort, setSort] = useState<SortMode>('newest');
  const [rangeKey, setRangeKey] = useState<RangeKey>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const rangeActive = isRangeActive(rangeKey, customFrom, customTo);
  const anyActive =
    rangeActive || query.trim() !== '' || risk !== 'all' || action !== 'all';

  // `now` captured when the selection changes (not every render), so quick-picks
  // stay a stable window and don't thrash the filter memo downstream.
  const range = useMemo(
    () => computeRange(rangeKey, customFrom, customTo),
    [rangeKey, customFrom, customTo]
  );

  const activeParts: string[] = [];
  if (rangeActive) activeParts.push(rangeLabel(rangeKey, customFrom, customTo));
  if (risk !== 'all') activeParts.push(risk);
  if (action !== 'all') activeParts.push(ACTION_LABELS[action] ?? action);
  if (query.trim()) activeParts.push(`“${query.trim()}”`);

  function clearFilters() {
    setQuery('');
    setRisk('all');
    setAction('all');
    setRangeKey('all');
    setCustomFrom('');
    setCustomTo('');
  }

  return {
    query, setQuery,
    risk, setRisk,
    action, setAction,
    sort, setSort,
    rangeKey, setRangeKey,
    customFrom, setCustomFrom,
    customTo, setCustomTo,
    range,
    rangeActive,
    anyActive,
    activeParts,
    clearFilters,
  };
}
