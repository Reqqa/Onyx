"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import type { PrivacyBreachLog } from '@/lib/types';
import type { BreachFilterState } from '@/hooks/useBreachFilters';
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
  filters,
}: {
  breaches: PrivacyBreachLog[];
  flashIds: Set<string | number>;
  filters: BreachFilterState;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const isInitialRef = useRef(true);

  const filtered = useMemo(
    () => filterBreaches(breaches, { query: filters.query, status: filters.status, risk: filters.risk, range: filters.range }),
    [breaches, filters.query, filters.status, filters.risk, filters.range]
  );

  const sorted = useMemo(
    () => (filters.sort === 'risk' ? sortByRiskDesc(filtered, (r) => r.risk_score) : filtered),
    [filtered, filters.sort]
  );

  useEffect(() => {
    if (isInitialRef.current) {
      isInitialRef.current = false;
      return;
    }
    setPage(1);
  }, [filters.query, filters.status, filters.risk, filters.sort, filters.rangeKey, filters.customFrom, filters.customTo, pageSize]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const clampedPage = Math.min(Math.max(1, page), pageCount);
  const shown = sorted.slice((clampedPage - 1) * pageSize, clampedPage * pageSize);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="min-w-44 flex-1">
          <SearchInput
            id="breach-search"
            label="Search breach log"
            placeholder="Search file or destination…"
            value={filters.query}
            onChange={filters.setQuery}
          />
        </div>
        <TimeRangeSelect
          value={filters.rangeKey}
          onChange={filters.setRangeKey}
          customFrom={filters.customFrom}
          customTo={filters.customTo}
          onCustomFrom={filters.setCustomFrom}
          onCustomTo={filters.setCustomTo}
        />
        <FilterSelect label="Status" value={filters.status} options={STATUS_OPTIONS} onChange={filters.setStatus} />
        <FilterSelect label="Risk" value={filters.risk} options={RISK_OPTIONS} onChange={filters.setRisk} />
        <FilterSelect label="Sort" value={filters.sort} options={SORT_OPTIONS} onChange={(v) => filters.setSort(v as SortMode)} />
      </div>

      <div className="mb-2">
        <ResultSummary
          filteredCount={filtered.length}
          totalCount={breaches.length}
          noun="breaches"
          filtersActive={filters.anyActive}
          activeParts={filters.activeParts}
          onClear={filters.clearFilters}
        />
      </div>

      {filtered.length === 0 ? (
        <NoMatches onClear={filters.clearFilters} />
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
