import { Button } from '@/components/ui/button';

// Distinct from the empty state (which means "no records exist at all"): this
// means records exist but the active search/filters excluded them all.
export function NoMatches({ onClear }: { onClear: () => void }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-card/30 p-8 text-center">
      <p className="text-xs tracking-tight text-muted-foreground/60">No matches</p>
      <p className="mt-2 text-sm text-muted-foreground">
        No records match your current search or filters.
      </p>
      <Button variant="outline" size="sm" onClick={onClear} className="mt-3 text-xs">
        Clear filters
      </Button>
    </div>
  );
}
