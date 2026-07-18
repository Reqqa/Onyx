import { useMemo, useState } from 'react';
import { computeRange, isRangeActive, rangeLabel, type RangeKey } from '@/lib/timeRange';
import type { SortMode } from '@/lib/sort';

export type BreachFilterState = ReturnType<typeof useBreachFilters>;

const STATUS_LABELS: Record<string, string> = {
  BREACH_DETECTED: 'Breach',
  CLEAN: 'Clean',
};

export function useBreachFilters() {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [risk, setRisk] = useState('all');
  const [sort, setSort] = useState<SortMode>('newest');
  const [rangeKey, setRangeKey] = useState<RangeKey>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const rangeActive = isRangeActive(rangeKey, customFrom, customTo);
  const anyActive =
    rangeActive || query.trim() !== '' || status !== 'all' || risk !== 'all';

  const range = useMemo(
    () => computeRange(rangeKey, customFrom, customTo),
    [rangeKey, customFrom, customTo]
  );

  const activeParts: string[] = [];
  if (rangeActive) activeParts.push(rangeLabel(rangeKey, customFrom, customTo));
  if (status !== 'all') activeParts.push(STATUS_LABELS[status] ?? status);
  if (risk !== 'all') activeParts.push(risk);
  if (query.trim()) activeParts.push(`"${query.trim()}"`);

  function clearFilters() {
    setQuery('');
    setStatus('all');
    setRisk('all');
    setRangeKey('all');
    setCustomFrom('');
    setCustomTo('');
  }

  return {
    query, setQuery,
    status, setStatus,
    risk, setRisk,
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
