'use client';

import { useState } from 'react';
import { supabase } from '@/utils/supabase';
import { ApprovalRequest } from '@/lib/types';
import { Button } from '@/components/ui/button';

interface Props {
  approval: ApprovalRequest;
  onClose: () => void;
  onDecisionMade: () => void;
}

const DEMO_ADMIN_ID = 'admin@onyx.dev';

export function ApprovalDecisionForm({ approval, onClose, onDecisionMade }: Props) {
  const [decision, setDecision] = useState<'APPROVED' | 'REJECTED' | null>(null);
  const [feedback, setFeedback] = useState('');
  const [reasoning, setReasoning] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isViewOnly = approval.status !== 'PENDING';

  async function handleSubmit() {
    if (!decision || !feedback.trim()) return;
    setSubmitting(true);
    setError(null);

    try {
      const now = new Date().toISOString();

      // 1. Update approval_request
      const { error: approvalErr } = await supabase
        .from('approval_requests')
        .update({
          admin_id: DEMO_ADMIN_ID,
          admin_decision: decision,
          admin_feedback: feedback.trim(),
          admin_reasoning: reasoning.trim() || null,
          decision_made_at: now,
          status: decision,
          updated_at: now,
        })
        .eq('id', approval.id);

      if (approvalErr) throw new Error(approvalErr.message);

      // 2. Log the decision
      const { error: logErr } = await supabase
        .from('approval_decision_log')
        .insert({
          approval_request_id: approval.id,
          organization_id: approval.organization_id,
          decision,
          admin_id: DEMO_ADMIN_ID,
          admin_feedback: feedback.trim(),
          reasoning: reasoning.trim() || null,
        });

      if (logErr) console.error('[Onyx] Decision log failed:', logErr.message);

      // 3. Update prompt_interception status
      const { error: interceptErr } = await supabase
        .from('prompt_interceptions')
        .update({
          approval_status: decision,
          admin_feedback: feedback.trim(),
          status: decision,
        })
        .eq('id', approval.prompt_interception_id);

      if (interceptErr) console.error('[Onyx] Interception update failed:', interceptErr.message);

      // 4. Create user notification
      await supabase.from('approval_notifications').insert({
        approval_request_id: approval.id,
        user_id: approval.user_id,
        notification_type: decision,
        message_sent: feedback.trim(),
      });

      onDecisionMade();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="relative mx-4 w-full max-w-2xl rounded-xl border border-border bg-background shadow-2xl">
        <div className="max-h-[90vh] overflow-y-auto">
          <div className="p-6">
            <div className="mb-4 flex items-start justify-between gap-4">
              <h3 className="text-lg font-bold">
                {isViewOnly ? 'Approval Details' : 'Review Approval Request'}
              </h3>
              <button
                onClick={onClose}
                className="rounded p-1 text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>

            {/* Request summary */}
            <div className="mb-4 rounded-lg bg-muted/40 p-4 text-sm space-y-1">
              <p><span className="text-muted-foreground">User:</span> {approval.user_id}</p>
              <p><span className="text-muted-foreground">Category:</span> {approval.risk_category.replace(/_/g, ' ')}</p>
              <p><span className="text-muted-foreground">Risk Score:</span> <span className="font-bold">{approval.risk_score}/100</span></p>
              <p><span className="text-muted-foreground">Submitted:</span> {new Date(approval.created_at).toLocaleString()}</p>
              {approval.decision_made_at && (
                <p><span className="text-muted-foreground">Decided:</span> {new Date(approval.decision_made_at).toLocaleString()}</p>
              )}
            </div>

            {/* Reason flagged */}
            <div className="mb-4 rounded-lg border-l-4 border-orange-400 bg-orange-50 p-4 dark:bg-orange-900/10">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-orange-700 dark:text-orange-400">
                Reason Flagged
              </p>
              <p className="text-sm text-foreground">{approval.risk_reason}</p>
            </div>

            {/* Flagged prompt excerpt */}
            <div className="mb-6 rounded-lg border-l-4 border-yellow-400 bg-yellow-50 p-4 dark:bg-yellow-900/10">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-yellow-700 dark:text-yellow-400">
                Flagged Prompt
              </p>
              <p className="text-sm italic text-muted-foreground line-clamp-4">
                &ldquo;{approval.flagged_prompt_excerpt}&rdquo;
              </p>
            </div>

            {isViewOnly ? (
              /* Read-only view of existing decision */
              <div className="space-y-3">
                <div className={`rounded-lg p-3 text-sm font-semibold ${
                  approval.admin_decision === 'APPROVED'
                    ? 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-300'
                    : 'bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-300'
                }`}>
                  Decision: {approval.admin_decision}
                </div>
                {approval.admin_feedback && (
                  <div className="rounded-lg bg-muted/40 p-3 text-sm">
                    <p className="mb-1 font-semibold text-muted-foreground">Admin Feedback</p>
                    <p>{approval.admin_feedback}</p>
                  </div>
                )}
                <Button variant="outline" onClick={onClose} className="w-full">Close</Button>
              </div>
            ) : (
              /* Decision form */
              <>
                {/* Decision buttons */}
                <div className="mb-5 flex gap-3">
                  <button
                    onClick={() => setDecision('APPROVED')}
                    className={`flex-1 rounded-lg py-2.5 px-4 font-semibold text-sm transition-colors ${
                      decision === 'APPROVED'
                        ? 'bg-green-600 text-white'
                        : 'bg-muted hover:bg-green-50 dark:hover:bg-green-900/20 text-foreground'
                    }`}
                  >
                    ✓ Approve
                  </button>
                  <button
                    onClick={() => setDecision('REJECTED')}
                    className={`flex-1 rounded-lg py-2.5 px-4 font-semibold text-sm transition-colors ${
                      decision === 'REJECTED'
                        ? 'bg-red-600 text-white'
                        : 'bg-muted hover:bg-red-50 dark:hover:bg-red-900/20 text-foreground'
                    }`}
                  >
                    ✕ Reject
                  </button>
                </div>

                {decision && (
                  <div className="space-y-4">
                    {/* User-visible feedback (required) */}
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold">
                        Feedback for User <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        value={feedback}
                        onChange={e => setFeedback(e.target.value)}
                        placeholder={
                          decision === 'APPROVED'
                            ? 'e.g., "This looks appropriate. You may proceed."'
                            : 'e.g., "This request contains personal data that cannot be shared with external AI tools. Please remove the identifiers and try again."'
                        }
                        className="w-full rounded-md border border-border bg-background p-3 text-sm outline-none focus:ring-1 focus:ring-ring"
                        rows={3}
                      />
                    </div>

                    {/* Internal reasoning (optional) */}
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-muted-foreground">
                        Internal Reasoning (not shown to user)
                      </label>
                      <textarea
                        value={reasoning}
                        onChange={e => setReasoning(e.target.value)}
                        placeholder="e.g., Violates data retention policy section 3.2"
                        className="w-full rounded-md border border-border bg-background p-3 text-sm outline-none focus:ring-1 focus:ring-ring"
                        rows={2}
                      />
                    </div>

                    {error && (
                      <p className="text-sm text-red-500">{error}</p>
                    )}

                    <div className="flex gap-3">
                      <Button
                        onClick={handleSubmit}
                        disabled={submitting || !feedback.trim()}
                        className="flex-1"
                      >
                        {submitting ? 'Submitting…' : 'Submit Decision'}
                      </Button>
                      <Button variant="outline" onClick={onClose} className="flex-1">
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {!decision && (
                  <Button variant="outline" onClick={onClose} className="w-full">
                    Cancel
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
