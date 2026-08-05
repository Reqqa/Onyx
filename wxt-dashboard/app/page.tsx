"use client";

import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useInterceptionFilters } from '@/hooks/useInterceptionFilters';
import { useBreachFilters } from '@/hooks/useBreachFilters';
import { OverviewBand } from '@/components/OverviewBand';
import { EmptyState } from '@/components/EmptyState';
import { ErrorBanner } from '@/components/ErrorBanner';
import { InterceptionList } from '@/components/InterceptionList';
import { BreachList } from '@/components/BreachList';
import { OverviewCharts } from '@/components/OverviewCharts';
import { ApprovalQueue } from '@/components/ApprovalQueue';
import { FeedbackAggregator } from '@/components/FeedbackAggregator';
import { UserApprovalHistory } from '@/components/UserApprovalHistory';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type DashboardView = 'interceptions' | 'breaches' | 'approvals';

function TabCount({ value }: { value: number }) {
  return (
    <span className="rounded-full bg-foreground/10 px-1.5 py-px text-[11px] font-medium tabular-nums group-data-active:bg-primary/15 group-data-active:text-primary">
      {value}
    </span>
  );
}

export default function Home() {
  const [tab, setTab] = useState<DashboardView>('interceptions');
  const { breaches, interceptions, loading, error, stats, fetchAll, flashIds } = useDashboardData();
  const interceptionFilters = useInterceptionFilters();
  const breachFilters = useBreachFilters();

  const initialLoading = loading && interceptions.length === 0 && breaches.length === 0;

  const pendingCount = interceptions.filter(
    i => i.status === 'PENDING_APPROVAL' && i.approval_status === 'PENDING'
  ).length;

  const skeleton = (
    <div className="grid gap-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-11 w-full rounded-md" />
      ))}
    </div>
  );

  return (
    <div className="flex min-h-full flex-col">
      {/* Header */}
      <header className="relative flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
        <div
          className="onyx-grid pointer-events-none absolute inset-0 opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent)]"
          aria-hidden="true"
        />
        <div className="relative flex min-w-0 items-center gap-3">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-2xl leading-none tracking-tight text-foreground">Onyx</span>
            <span
              className="h-1.5 w-1.5 translate-y-[-1px] rounded-full bg-emerald-500 shadow-[0_0_8px] shadow-emerald-500/70"
              aria-hidden="true"
            />
          </div>
          <div className="hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
          <p className="hidden max-w-md truncate text-xs text-muted-foreground sm:block">
            Monitors what your team sends to AI tools and flags risky or sensitive content before it leaves the browser.
          </p>
        </div>
        <div className="relative flex items-center gap-3">
          <div className="flex shrink-0 items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping"></span>
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
            </span>
            <p className="text-xs text-muted-foreground">LIVE · postgres_changes</p>
          </div>
          <Button variant="outline" size="sm" onClick={fetchAll} className="gap-2 text-xs">
            <RefreshCw className={loading ? 'motion-safe:animate-spin' : ''} />
            Force Sync
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6">
        {error && <ErrorBanner message={error} onRetry={fetchAll} />}

        {/* Overview band: posture + KPIs */}
        <OverviewBand stats={stats} />

        {/* Charts for the active tab */}
        {tab !== 'approvals' && (
          <OverviewCharts
            tab={tab as 'interceptions' | 'breaches'}
            interceptions={interceptions}
            breaches={breaches}
            interceptionRange={interceptionFilters.range}
            interceptionRangeKey={interceptionFilters.rangeKey}
            breachRange={breachFilters.range}
            breachRangeKey={breachFilters.rangeKey}
          />
        )}

        {/* Tabs */}
        <Tabs value={tab} onValueChange={(v: string) => setTab(v as DashboardView)} className="gap-4">
          <TabsList aria-label="Dashboard section" className="h-9 bg-muted/60 p-1">
            <TabsTrigger
              value="interceptions"
              className="group gap-1.5 px-3"
              title="Prompts flagged and paused before being sent."
            >
              Prompt Interceptions
              <TabCount value={interceptions.length} />
            </TabsTrigger>
            <TabsTrigger
              value="breaches"
              className="group gap-1.5 px-3"
              title="Files or text sent that were found to contain sensitive/private data."
            >
              File Breach Log
              <TabCount value={breaches.length} />
            </TabsTrigger>
            <TabsTrigger
              value="approvals"
              className="group gap-1.5 px-3"
              title="Admin review queue for high-risk intercepted prompts."
            >
              Approval Queue
              {pendingCount > 0 && (
                <span className="rounded-full bg-red-500/15 px-1.5 py-px text-[11px] font-bold tabular-nums text-red-500">
                  {pendingCount}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="interceptions">
            {initialLoading ? (
              skeleton
            ) : interceptions.length === 0 ? (
              <EmptyState text="No prompts intercepted yet. Type a risky prompt in ChatGPT / Claude / Gemini with the extension running." />
            ) : (
              <InterceptionList interceptions={interceptions} flashIds={flashIds} filters={interceptionFilters} />
            )}
          </TabsContent>

          <TabsContent value="breaches">
            {initialLoading ? (
              skeleton
            ) : breaches.length === 0 ? (
              <EmptyState text="No breaches detected yet." />
            ) : (
              <BreachList breaches={breaches} flashIds={flashIds} filters={breachFilters} />
            )}
          </TabsContent>

          <TabsContent value="approvals" className="space-y-8">
            <ApprovalQueue />
            <div className="border-t border-border pt-6">
              <UserApprovalHistory />
            </div>
            <div className="border-t border-border pt-6">
              <FeedbackAggregator />
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
