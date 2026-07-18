"use client";

// Live result count + active-filter summary shown directly under the controls
// (above the table), so filter/search changes are visible without scrolling
// past the row list to the pagination footer.
export function ResultSummary({
  filteredCount,
  totalCount,
  noun,
  filtersActive,
  activeParts,
  onClear,
}: {
  filteredCount: number;
  totalCount: number;
  noun: string;
  filtersActive: boolean;
  activeParts: string[];
  onClear: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <p role="status" aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
        <span className="font-semibold text-foreground">{filteredCount}</span> of {totalCount} {noun}
      </p>
      {filtersActive && (
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[11px] text-muted-foreground">
            <span className="text-muted-foreground/70">Filtering: </span>
            {activeParts.join(' · ')}
          </span>
          <button
            type="button"
            onClick={onClear}
            className="shrink-0 rounded-md border border-border px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}
