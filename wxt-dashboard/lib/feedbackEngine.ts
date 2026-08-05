// lib/feedbackEngine.ts
// ============================================================
// ONYX SYSTEMATIC FEEDBACK ENGINE (dashboard copy)
// ============================================================
// Mirror of wxt-app/utils/feedbackEngine.ts. The extension and the
// dashboard are separate packages and cannot import across the
// workspace boundary, so the pure aggregation logic is duplicated
// here. Keep the two files in sync when the algorithm changes.
//
// Powers the Feedback Patterns & Insights panel: when the
// `feedback_patterns` table has not been materialized by a scheduled
// job yet, the dashboard derives the same patterns live from the raw
// `approval_requests` rows so the panel is never empty.
// ============================================================

import type { ApprovalRequest, FeedbackPattern, RiskCategory } from '@/lib/types';

const TRAINING_TOPICS: Record<string, string> = {
  CREDENTIAL_EXPOSURE:
    'Never paste API keys, tokens, or passwords into AI tools. Use a secrets manager and rotate exposed credentials immediately.',
  PII_EXPOSURE:
    'Remove or pseudonymize personal identifiers (names, national IDs, emails) before using external AI tools.',
  DATA_SENSITIVITY:
    'Confidential and financial data must stay inside sanctioned systems. Summarize without the sensitive specifics.',
  POLICY_VIOLATION:
    'Proprietary source code cannot be shared with public AI tools. Describe the problem abstractly instead.',
  PERM_VIOLATION:
    'This data is above your sharing permission level. Route the request through your data owner first.',
  UNCLASSIFIED:
    'Review the acceptable-use policy for generative AI before sending flagged content.',
};

const MIN_REJECTIONS_FOR_TRAINING = 3;
const LOW_APPROVAL_RATE = 50;

function toDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function rankByFrequency(ids: string[], limit = 5): string[] {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id);
}

/**
 * Derive one FeedbackPattern per risk category from raw approval requests.
 * Returns rows shaped like the `feedback_patterns` table (minus id/timestamps)
 * so the FeedbackAggregator can render them interchangeably.
 */
export function deriveFeedbackPatterns(
  requests: ApprovalRequest[],
  organizationId = 'default-org',
): FeedbackPattern[] {
  const scoped = requests.filter((r) => r.organization_id === organizationId);
  if (scoped.length === 0) return [];

  let minTs = Infinity;
  let maxTs = -Infinity;
  const byCategory = new Map<RiskCategory, ApprovalRequest[]>();

  for (const r of scoped) {
    const ts = new Date(r.created_at).getTime();
    if (!Number.isNaN(ts)) {
      if (ts < minTs) minTs = ts;
      if (ts > maxTs) maxTs = ts;
    }
    const key = (r.risk_category || 'UNCLASSIFIED') as RiskCategory;
    const bucket = byCategory.get(key);
    if (bucket) bucket.push(r);
    else byCategory.set(key, [r]);
  }

  const period_start = toDateOnly(new Date(Number.isFinite(minTs) ? minTs : Date.now()));
  const period_end = toDateOnly(new Date(Number.isFinite(maxTs) ? maxTs : Date.now()));

  const patterns: FeedbackPattern[] = [];
  for (const [category, rows] of byCategory) {
    const approved = rows.filter((r) => (r.admin_decision ?? r.status) === 'APPROVED');
    const rejected = rows.filter((r) => (r.admin_decision ?? r.status) === 'REJECTED');
    const decided = approved.length + rejected.length;
    const approval_rate = decided > 0 ? Math.round((approved.length / decided) * 100) : 0;

    const rejectedUsers = rankByFrequency(rejected.map((r) => r.user_id));
    const recommended_training =
      rejected.length >= MIN_REJECTIONS_FOR_TRAINING && approval_rate < LOW_APPROVAL_RATE;

    const rejection_reason =
      [...rejected]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .find((r) => r.admin_feedback)?.admin_feedback ?? null;

    patterns.push({
      id: `derived-${category}`,
      organization_id: organizationId,
      risk_category: category,
      rejection_reason,
      total_flagged: rows.length,
      total_approved: approved.length,
      total_rejected: rejected.length,
      approval_rate,
      top_affected_users: rejectedUsers,
      top_affected_teams: [],
      recommended_training,
      training_topic: recommended_training
        ? TRAINING_TOPICS[category] ?? TRAINING_TOPICS.UNCLASSIFIED
        : null,
      calculated_at: new Date().toISOString(),
      period_start,
      period_end,
    });
  }

  return patterns.sort(
    (a, b) => b.total_rejected - a.total_rejected || a.approval_rate - b.approval_rate,
  );
}
