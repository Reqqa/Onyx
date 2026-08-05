// utils/feedbackEngine.ts
// ============================================================
// ONYX SYSTEMATIC FEEDBACK ENGINE
// ============================================================
// Analyzes the organization's approval decisions to surface
// systemic patterns: which risk categories drive the most
// rejections, which users repeatedly trip the same policy, and
// where targeted training would reduce future violations.
//
// Pure functions only — no browser/DOM/network dependencies — so
// the same logic can run in the extension background, a dashboard
// view, or a scheduled edge function without modification.
// ============================================================

export type RiskCategory =
  | 'DATA_SENSITIVITY'
  | 'POLICY_VIOLATION'
  | 'PERM_VIOLATION'
  | 'CREDENTIAL_EXPOSURE'
  | 'PII_EXPOSURE'
  | 'UNCLASSIFIED';

/** Minimal shape of an approval_requests row this engine needs. */
export interface ApprovalRecord {
  user_id: string;
  organization_id: string;
  risk_category: RiskCategory | string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  admin_decision?: 'APPROVED' | 'REJECTED' | null;
  admin_feedback?: string | null;
  created_at: string;
}

export interface FeedbackPattern {
  organization_id: string;
  risk_category: RiskCategory | string;
  rejection_reason: string | null;
  total_flagged: number;
  total_approved: number;
  total_rejected: number;
  approval_rate: number; // 0-100, decided requests only
  top_affected_users: string[];
  top_affected_teams: string[];
  recommended_training: boolean;
  training_topic: string | null;
  period_start: string; // ISO date (YYYY-MM-DD)
  period_end: string;   // ISO date (YYYY-MM-DD)
}

// Human-readable training guidance per category. Used when the
// rejection signal for a category crosses the recommendation threshold.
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

// A category is flagged for training when there is a meaningful volume
// of rejections AND the approval rate is low — i.e. users keep sending
// content that admins keep blocking.
const MIN_REJECTIONS_FOR_TRAINING = 3;
const LOW_APPROVAL_RATE = 50;

function toDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Rank users by how many times they appear, most frequent first. */
function rankByFrequency(ids: string[], limit = 5): string[] {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id);
}

/**
 * Roll up raw approval records into one FeedbackPattern per risk category.
 * `periodStart`/`periodEnd` default to the min/max created_at in the data.
 */
export function aggregateFeedbackPatterns(
  records: ApprovalRecord[],
  organizationId = 'default-org',
): FeedbackPattern[] {
  const scoped = records.filter((r) => r.organization_id === organizationId);
  if (scoped.length === 0) return [];

  let minTs = Infinity;
  let maxTs = -Infinity;
  const byCategory = new Map<string, ApprovalRecord[]>();

  for (const r of scoped) {
    const ts = new Date(r.created_at).getTime();
    if (!Number.isNaN(ts)) {
      if (ts < minTs) minTs = ts;
      if (ts > maxTs) maxTs = ts;
    }
    const key = r.risk_category || 'UNCLASSIFIED';
    const bucket = byCategory.get(key);
    if (bucket) bucket.push(r);
    else byCategory.set(key, [r]);
  }

  const periodStart = toDateOnly(new Date(Number.isFinite(minTs) ? minTs : Date.now()));
  const periodEnd = toDateOnly(new Date(Number.isFinite(maxTs) ? maxTs : Date.now()));

  const patterns: FeedbackPattern[] = [];
  for (const [category, rows] of byCategory) {
    const approved = rows.filter((r) => (r.admin_decision ?? r.status) === 'APPROVED');
    const rejected = rows.filter((r) => (r.admin_decision ?? r.status) === 'REJECTED');
    const decided = approved.length + rejected.length;
    const approvalRate = decided > 0 ? Math.round((approved.length / decided) * 100) : 0;

    const rejectedUsers = rankByFrequency(rejected.map((r) => r.user_id));
    const needsTraining =
      rejected.length >= MIN_REJECTIONS_FOR_TRAINING && approvalRate < LOW_APPROVAL_RATE;

    // Most recent admin feedback on a rejection is the most representative
    // "why" for this category.
    const lastRejectionFeedback =
      [...rejected]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .find((r) => r.admin_feedback)?.admin_feedback ?? null;

    patterns.push({
      organization_id: organizationId,
      risk_category: category,
      rejection_reason: lastRejectionFeedback,
      total_flagged: rows.length,
      total_approved: approved.length,
      total_rejected: rejected.length,
      approval_rate: approvalRate,
      top_affected_users: rejectedUsers,
      top_affected_teams: [],
      recommended_training: needsTraining,
      training_topic: needsTraining ? TRAINING_TOPICS[category] ?? TRAINING_TOPICS.UNCLASSIFIED : null,
      period_start: periodStart,
      period_end: periodEnd,
    });
  }

  // Highest-signal categories first: most rejections, then lowest approval rate.
  return patterns.sort(
    (a, b) => b.total_rejected - a.total_rejected || a.approval_rate - b.approval_rate,
  );
}

/**
 * Per-user training suggestions: users who accumulate repeated rejections
 * in a single category are surfaced with a targeted recommendation an admin
 * can act on ("This user receives many rejections for X — consider training").
 */
export interface TrainingSuggestion {
  user_id: string;
  risk_category: string;
  rejection_count: number;
  message: string;
}

export function suggestTargetedTraining(
  records: ApprovalRecord[],
  organizationId = 'default-org',
  minRejections = MIN_REJECTIONS_FOR_TRAINING,
): TrainingSuggestion[] {
  const scoped = records.filter(
    (r) => r.organization_id === organizationId && (r.admin_decision ?? r.status) === 'REJECTED',
  );

  const counts = new Map<string, { user: string; category: string; n: number }>();
  for (const r of scoped) {
    const category = r.risk_category || 'UNCLASSIFIED';
    const key = `${r.user_id}::${category}`;
    const entry = counts.get(key);
    if (entry) entry.n += 1;
    else counts.set(key, { user: r.user_id, category, n: 1 });
  }

  const suggestions: TrainingSuggestion[] = [];
  for (const { user, category, n } of counts.values()) {
    if (n < minRejections) continue;
    suggestions.push({
      user_id: user,
      risk_category: category,
      rejection_count: n,
      message: `${user} has ${n} rejected requests for ${category.replace(/_/g, ' ').toLowerCase()}. ${
        TRAINING_TOPICS[category] ?? TRAINING_TOPICS.UNCLASSIFIED
      }`,
    });
  }

  return suggestions.sort((a, b) => b.rejection_count - a.rejection_count);
}
