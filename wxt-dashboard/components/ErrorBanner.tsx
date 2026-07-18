import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';

// Distinct from the empty state: a failed sync is a problem, not an absence of
// data. Shows what failed and offers a retry (reusing fetchAll / Force Sync).
export function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3"
    >
      <AlertTriangle className="size-4 shrink-0 text-red-400" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-red-300">Sync failed</p>
        <p className="text-[11px] text-red-300/80">{message}</p>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={onRetry}
        className="border-red-500/40 text-xs text-red-200 hover:bg-red-500/20"
      >
        Retry
      </Button>
    </div>
  );
}
