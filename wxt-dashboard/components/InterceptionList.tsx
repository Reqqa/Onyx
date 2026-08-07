"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Paperclip } from 'lucide-react';
import type { PromptInterception } from '@/lib/types';
import { riskBadge, riskBar, actionBadge } from '@/lib/badges';
import type { InterceptionFilterState } from '@/hooks/useInterceptionFilters';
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
import { filterInterceptions } from '@/lib/filters';
import { sortByRiskDesc, type SortMode } from '@/lib/sort';

const DEFAULT_PAGE_SIZE = 10;

const RISK_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'All' },
  { value: 'LOW', label: 'LOW' },
  { value: 'MEDIUM', label: 'MEDIUM' },
  { value: 'HIGH', label: 'HIGH' },
  { value: 'CRITICAL', label: 'CRITICAL' },
];

const ACTION_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'All' },
  { value: 'auto_allowed', label: 'Auto-Allowed' },
  { value: 'send_anyway', label: 'Sent Anyway' },
  { value: 'modify', label: 'Modified' },
  { value: 'approval', label: 'Approval' },
  { value: 'cancel', label: 'Blocked' },
  { value: 'pending', label: 'Pending' },
];

const SORT_OPTIONS: SelectOption[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'risk', label: 'Risk' },
];

// Compact table timestamp; the full locale string lives in the expanded detail
// (and in the cell's title attribute) so no precision is lost.
function shortTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function InterceptionList({
  interceptions,
  flashIds,
  filters,
}: {
  interceptions: PromptInterception[];
  flashIds: Set<string | number>;
  // Filter state is lifted to the page so the overview charts share it.
  filters: InterceptionFilterState;
}) {
  const {
    query, setQuery,
    risk, setRisk,
    action, setAction,
    sort, setSort,
    rangeKey, setRangeKey,
    customFrom, setCustomFrom,
    customTo, setCustomTo,
    range,
    anyActive,
    activeParts,
    clearFilters,
  } = filters;

  const [expanded, setExpanded] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const isInitialRef = useRef(true);

  const filtered = useMemo(
    () => filterInterceptions(interceptions, { query, risk, action, range }),
    [interceptions, query, risk, action, range]
  );

  // Sort AFTER filtering, before the pagination slice.
  const sorted = useMemo(
    () => (sort === 'risk' ? sortByRiskDesc(filtered, (r) => r.risk_classification) : filtered),
    [filtered, sort]
  );

  // Any filter / sort / range / search / page-size change resets to page 1.
  // Realtime inserts don't touch these deps, so live rows never reset the page.
  useEffect(() => {
    if (isInitialRef.current) {
      isInitialRef.current = false;
      return;
    }
    setPage(1);
  }, [query, risk, action, sort, rangeKey, customFrom, customTo, pageSize]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const clampedPage = Math.min(Math.max(1, page), pageCount);
  const shown = sorted.slice((clampedPage - 1) * pageSize, clampedPage * pageSize);

  function toggle(id: string) {
    setExpanded((prev) => (prev === id ? null : id));
  }

  return (
    <div>
      {/* Single quiet toolbar row: search + compact dropdowns. */}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="min-w-44 flex-1">
          <SearchInput
            id="interception-search"
            label="Search interceptions"
            placeholder="Search user, tool, file, or prompt…"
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
        <FilterSelect label="Risk" value={risk} options={RISK_OPTIONS} onChange={setRisk} />
        <FilterSelect label="Action" value={action} options={ACTION_OPTIONS} onChange={setAction} />
        <FilterSelect label="Sort" value={sort} options={SORT_OPTIONS} onChange={(v) => setSort(v as SortMode)} />
      </div>

      <div className="mb-2">
        <ResultSummary
          filteredCount={filtered.length}
          totalCount={interceptions.length}
          noun="interceptions"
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
                  <TableHead className="h-8 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">User</TableHead>
                  <TableHead className="h-8 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Tool</TableHead>
                  <TableHead className="h-8 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Risk</TableHead>
                  <TableHead className="h-8 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Action</TableHead>
                  <TableHead className="h-8 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Files</TableHead>
                  <TableHead className="h-8 text-right text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Issues</TableHead>
                  <TableHead className="h-8 w-8" aria-label="Details" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((log) => {
                  const open = expanded === log.id;
                  const flashing = flashIds.has(log.id);
                  const hasDetail =
                    Boolean(log.prompt_excerpt) || (log.detected_issues?.length ?? 0) > 0;
                  return [
                    <TableRow
                      key={log.id}
                      data-flash={flashing ? 'true' : undefined}
                      onClick={() => toggle(log.id)}
                      className="cursor-pointer border-border/60 hover:bg-muted/40 motion-safe:data-[flash]:animate-[onyx-arrive_2.2s_ease-out]"
                    >
                      <TableCell className="relative py-1.5 pl-4 text-xs text-muted-foreground tabular-nums" title={new Date(log.created_at).toLocaleString()}>
                        <span
                          className={`absolute inset-y-0 left-0 w-0.5 ${riskBar[log.risk_classification] ?? riskBar.LOW}`}
                          aria-hidden="true"
                        />
                        {shortTime(log.created_at)}
                      </TableCell>
                      <TableCell className="py-1.5 text-xs font-medium">{log.user_id}</TableCell>
                      <TableCell className="py-1.5 text-xs text-muted-foreground">{log.source_tool}</TableCell>
                      <TableCell className="py-1.5">
                        <Badge variant="outline" className={`text-[10px] ${riskBadge[log.risk_classification] ?? riskBadge.LOW}`}>
                          {log.risk_classification}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-1.5">
                        {log.user_action ? (
                          <Badge variant="outline" className={`text-[10px] ${actionBadge[log.user_action]?.cls ?? ''}`}>
                            {actionBadge[log.user_action]?.label ?? log.user_action}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="border-slate-600/40 bg-slate-500/10 text-[10px] text-slate-400">
                            Pending
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="max-w-40 truncate py-1.5 text-xs text-muted-foreground" title={log.file_names?.join(', ') || undefined}>
                        {log.file_names?.length > 0 ? (
                          <span className="inline-flex max-w-full items-center gap-1">
                            <Paperclip className="size-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{log.file_names.join(', ')}</span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground/40">—</span>
                        )}
                      </TableCell>
                      <TableCell className={`py-1.5 text-right text-xs font-bold tabular-nums ${log.total_issues > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                        {log.total_issues}
                      </TableCell>
                      <TableCell className="w-8 py-1.5 pr-2">
                        <button
                          type="button"
                          aria-expanded={open}
                          aria-controls={`intercept-detail-${log.id}`}
                          aria-label={`${open ? 'Hide' : 'Show'} details for ${log.user_id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle(log.id);
                          }}
                          className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                        >
                          <ChevronRight
                            className={`size-4 transition-transform ${open ? 'rotate-90' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      </TableCell>
                    </TableRow>,
                    open && (
                      <TableRow key={`${log.id}-detail`} className="border-border/60 hover:bg-transparent">
                        <TableCell colSpan={8} className="p-0 whitespace-normal">
                          <div
                            id={`intercept-detail-${log.id}`}
                            role="region"
                            aria-label={`Detected issues for ${log.user_id}`}
                            className="grid gap-2 bg-muted/20 px-4 py-2.5"
                          >
                            <p className="text-[11px] text-muted-foreground">
                              <span className="tabular-nums">{new Date(log.created_at).toLocaleString()}</span>
                              {' · '}prompt length{' '}
                              <span className="tabular-nums text-foreground/80">{log.prompt_length}</span>
                              {log.decision_at && (
                                <>
                                  {' · '}decided{' '}
                                  <span className="tabular-nums">{new Date(log.decision_at).toLocaleString()}</span>
                                </>
                              )}
                            </p>
                            {log.prompt_excerpt && (
                              <p className="text-[11px] break-words text-muted-foreground/80">
                                “{log.prompt_excerpt}”
                              </p>
                            )}
                            {!hasDetail && (
                              <p className="text-[11px] text-muted-foreground/50">
                                No excerpt or detected issues recorded.
                              </p>
                            )}
                            {log.detected_issues?.map((issue, i) => (
                              <div key={i} className="flex items-start gap-2 text-xs">
                                <Badge variant="outline" className={`text-[10px] ${riskBadge[issue.severity] ?? riskBadge.LOW}`}>
                                  {issue.severity}
                                </Badge>
                                <div className="min-w-0">
                                  <span className="font-medium text-foreground/80">{issue.type}</span>
                                  <span className="text-muted-foreground"> — </span>
                                  <span className="break-all text-muted-foreground">{issue.text}</span>
                                  {issue.file && (
                                    <span className="text-indigo-300"> (📎 {issue.file})</span>
                                  )}
                                  <div className="text-sky-300/80">{issue.recommendation}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </TableCell>
                      </TableRow>
                    ),
                  ];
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
