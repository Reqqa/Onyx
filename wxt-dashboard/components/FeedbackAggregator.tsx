'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/utils/supabase';
import { ApprovalRequest, FeedbackPattern, RiskCategory } from '@/lib/types';
import { deriveFeedbackPatterns } from '@/lib/feedbackEngine';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

const CATEGORY_COLORS: Record<RiskCategory, string> = {
  DATA_SENSITIVITY:   'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  POLICY_VIOLATION:   'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  PERM_VIOLATION:     'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  CREDENTIAL_EXPOSURE:'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  PII_EXPOSURE:       'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  UNCLASSIFIED:       'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

function ApprovalRateBar({ rate }: { rate: number }) {
  const pct = Math.min(Math.max(Number(rate), 0), 100);
  const color = pct >= 70 ? 'bg-green-500' : pct >= 40 ? 'bg-yellow-500' : 'bg-red-500';
  return (
    <div className="mt-1 h-1.5 w-full rounded-full bg-muted">
      <div className={`h-1.5 rounded-full ${color} transition-all`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function FeedbackAggregator() {
  const [patterns, setPatterns] = useState<FeedbackPattern[]>([]);
  const [derived, setDerived] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      // Prefer materialized patterns from a scheduled job when present…
      const { data } = await supabase
        .from('feedback_patterns')
        .select('*')
        .eq('organization_id', 'default-org')
        .order('calculated_at', { ascending: false })
        .limit(9);

      if (data && data.length > 0) {
        setPatterns(data);
        setLoading(false);
        return;
      }

      // …otherwise derive them live from the raw approval decisions so the
      // panel reflects real activity without waiting for a batch job.
      const { data: requests } = await supabase
        .from('approval_requests')
        .select('*')
        .eq('organization_id', 'default-org');

      setPatterns(deriveFeedbackPatterns((requests as ApprovalRequest[]) ?? []));
      setDerived(true);
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return (
      <div className="space-y-3">
        <h2 className="text-xl font-bold">Feedback Patterns & Insights</h2>
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    );
  }

  if (patterns.length === 0) {
    return (
      <div className="space-y-3">
        <h2 className="text-xl font-bold">Feedback Patterns & Insights</h2>
        <p className="text-sm text-muted-foreground">
          No pattern data yet. Patterns are calculated once approvals accumulate.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Feedback Patterns & Insights</h2>
        <p className="text-sm text-muted-foreground">
          Calculated trends across your organization&apos;s approval decisions.
          {derived && <span className="ml-1 text-xs">(computed live from approval history)</span>}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {patterns.map(pattern => (
          <Card key={pattern.id} className="p-5 space-y-4">
            {/* Category header */}
            <div className="flex items-center justify-between">
              <Badge className={`text-xs font-semibold ${CATEGORY_COLORS[pattern.risk_category]}`}>
                {pattern.risk_category.replace(/_/g, ' ')}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {new Date(pattern.period_start).toLocaleDateString()} –{' '}
                {new Date(pattern.period_end).toLocaleDateString()}
              </span>
            </div>

            {/* Approval rate */}
            <div>
              <div className="flex items-end justify-between">
                <span className="text-xs text-muted-foreground">Approval Rate</span>
                <span className="text-2xl font-bold tabular-nums">{Number(pattern.approval_rate).toFixed(0)}%</span>
              </div>
              <ApprovalRateBar rate={Number(pattern.approval_rate)} />
            </div>

            {/* Counts */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-muted/40 p-2">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Flagged</p>
                <p className="font-bold tabular-nums">{pattern.total_flagged}</p>
              </div>
              <div className="rounded-md bg-green-500/10 p-2">
                <p className="text-[10px] text-green-600 dark:text-green-400 uppercase tracking-wide">Approved</p>
                <p className="font-bold tabular-nums text-green-600 dark:text-green-400">{pattern.total_approved}</p>
              </div>
              <div className="rounded-md bg-red-500/10 p-2">
                <p className="text-[10px] text-red-600 dark:text-red-400 uppercase tracking-wide">Rejected</p>
                <p className="font-bold tabular-nums text-red-600 dark:text-red-400">{pattern.total_rejected}</p>
              </div>
            </div>

            {/* Training recommendation */}
            {pattern.recommended_training && pattern.training_topic && (
              <div className="rounded-md border border-yellow-300 bg-yellow-50 p-3 dark:border-yellow-700 dark:bg-yellow-900/10">
                <p className="text-xs font-semibold text-yellow-800 dark:text-yellow-400">
                  ⚠ Training Recommended
                </p>
                <p className="mt-0.5 text-xs text-yellow-700 dark:text-yellow-300">
                  {pattern.training_topic}
                </p>
              </div>
            )}

            {/* Top affected users */}
            {pattern.top_affected_users?.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Top Affected Users</p>
                <div className="flex flex-wrap gap-1">
                  {pattern.top_affected_users.slice(0, 3).map(user => (
                    <Badge key={user} variant="outline" className="text-[10px]">
                      {user}
                    </Badge>
                  ))}
                  {pattern.top_affected_users.length > 3 && (
                    <Badge variant="outline" className="text-[10px]">
                      +{pattern.top_affected_users.length - 3} more
                    </Badge>
                  )}
                </div>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
