"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import type { PrivacyBreachLog } from '@/lib/types';
import { riskBar } from '@/lib/badges';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { TablePagination } from '@/components/TablePagination';
import { SearchInput } from '@/components/SearchInput';
import { FilterSelect, type SelectOption } from '@/components/FilterSelect';
import { TimeRangeSelect } from '@/components/TimeRangeSelect';
import { ResultSummary } from '@/components/ResultSummary';
import { NoMatches } from '@/components/NoMatches';
import { filterBreaches } from '@/lib/filters';
import { sortByRiskDesc, type SortMode } from '@/lib/sort';
import { computeRange, isRangeActive, rangeLabel, type RangeKey } from '@/lib/timeRange';

const DEFAULT_PAGE_SIZE = 10;

const STATUS_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'All' },
  { value: 'BREACH_DETECTED', label: 'Breach' },
  { value: 'CLEAN', label: 'Clean' },
];

const RISK_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'All' },
  { value: 'LOW', label: 'LOW' },
  { value: 'MEDIUM', label: 'MEDIUM' },
  { value: 'HIGH', label: 'HIGH' },
];

const SORT_OPTIONS: SelectOption[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'risk', label: 'Risk' },
];

function shortTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function BreachList({
  breaches,
  flashIds,
}: {
  breaches: PrivacyBreachLog[];
  flashIds: Set<string | number>;
}) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [risk, setRisk] = useState('all');
  const [sort, setSort] = useState<SortMode>('newest');
  const [rangeKey, setRangeKey] = useState<RangeKey>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const isInitialRef = useRef(true);

  const rangeActive = isRangeActive(rangeKey, customFrom, customTo);
  const anyActive =
    rangeActive || query.trim() !== '' || status !== 'all' || risk !== 'all';

  const range = useMemo(
    () => computeRange(rangeKey, customFrom, customTo),
    [rangeKey, customFrom, customTo]
  );

  const filtered = useMemo(
    () => filterBreaches(breaches, { query, status, risk, range }),
    [breaches, query, status, risk, range]
  );

  // Sort AFTER filtering, before the pagination slice.
  const sorted = useMemo(
    () => (sort === 'risk' ? sortByRiskDesc(filtered, (r) => r.risk_score) : filtered),
    [filtered, sort]
  );

  // Any filter / sort / range / search / page-size change resets to page 1.
  useEffect(() => {
    if (isInitialRef.current) {
      isInitialRef.current = false;
      return;
    }
    setPage(1);
  }, [query, status, risk, sort, rangeKey, customFrom, customTo, pageSize]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const clampedPage = Math.min(Math.max(1, page), pageCount);
  const shown = sorted.slice((clampedPage - 1) * pageSize, clampedPage * pageSize);

  const activeParts: string[] = [];
  if (rangeActive) activeParts.push(rangeLabel(rangeKey, customFrom, customTo));
  if (status !== 'all') activeParts.push(STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status);
  if (risk !== 'all') activeParts.push(risk);
  if (query.trim()) activeParts.push(`“${query.trim()}”`);

  function clearFilters() {
    setQuery('');
    setStatus('all');
    setRisk('all');
    setRangeKey('all');
    setCustomFrom('');
    setCustomTo('');
  }

  return (
    <div>
      {/* Single quiet toolbar row: search + compact dropdowns. */}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="min-w-44 flex-1">
          <SearchInput
            id="breach-search"
            label="Search breach log"
            placeholder="Search file or destination…"
            value={query}
            onChange={setQuery}
          />
        </div>
        <TimeRangeSelect
          value={rangeKey}
          onChange={setRangeKey}
          customFrom={customFrom}
          customTo={customTo}
          onCustomFrom={setCustomFrom}
          onCustomTo={setCustomTo}
        />
        <FilterSelect label="Status" value={status} options={STATUS_OPTIONS} onChange={setStatus} />
        <FilterSelect label="Risk" value={risk} options={RISK_OPTIONS} onChange={setRisk} />
        <FilterSelect label="Sort" value={sort} options={SORT_OPTIONS} onChange={(v) => setSort(v as SortMode)} />
      </div>

      <div className="mb-2">
        <ResultSummary
          filteredCount={filtered.length}
          totalCount={breaches.length}
          noun="breaches"
          filtersActive={anyActive}
          activeParts={activeParts}
          onClear={clearFilters}
        />
      </div>

      {filtered.length === 0 ? (
        <NoMatches onClear={clearFilters} />
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border border-border bg-card/40">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-8 pl-4 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Time</TableHead>
                  <TableHead className="h-8 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">File</TableHead>
                  <TableHead className="h-8 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Destination</TableHead>
                  <TableHead className="h-8 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Status</TableHead>
                  <TableHead className="h-8 pr-4 text-right text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Risk Score</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((log) => {
                  const breached = log.status === 'BREACH_DETECTED';
                  const flashing = flashIds.has(log.id);
                  return (
                    <TableRow
                      key={log.id}
                      data-flash={flashing ? 'true' : undefined}
                      className="border-border/60 hover:bg-muted/40 motion-safe:data-[flash]:animate-[onyx-arrive_2.2s_ease-out]"
                    >
                      <TableCell className="relative py-1.5 pl-4 text-xs text-muted-foreground tabular-nums" title={new Date(log.timestamp).toLocaleString()}>
                        <span
                          className={`absolute inset-y-0 left-0 w-0.5 ${riskBar[log.risk_score] ?? riskBar.LOW}`}
                          aria-hidden="true"
                        />
                        {shortTime(log.timestamp)}
                      </TableCell>
                      <TableCell className="max-w-56 truncate py-1.5 text-xs font-medium" title={log.file_name || undefined}>
                        {log.file_name || 'Network Scan'}
                      </TableCell>
                      <TableCell className="max-w-56 truncate py-1.5 text-xs text-muted-foreground" title={log.destination || undefined}>
                        {log.destination || 'Unknown'}
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${breached
                            ? 'border-red-400 bg-red-600 text-white'
                            : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'}`}
                        >
                          {log.status}
                        </Badge>
                      </TableCell>
                      <TableCell
                        className={`py-1.5 pr-4 text-right text-xs font-bold ${
                          log.risk_score === 'HIGH'
                            ? 'text-red-400'
                            : log.risk_score === 'MEDIUM'
                              ? 'text-yellow-300'
                              : 'text-emerald-300'
                        }`}
                      >
                        {log.risk_score}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <TablePagination
            page={clampedPage}
            pageCount={pageCount}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={setPageSize}
          />
        </>
      )}
    </div>
  );
}
