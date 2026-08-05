'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/utils/supabase';
import { ApprovalRequest } from '@/lib/types';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

// Per-user view of approval decisions. Helps an admin see who repeatedly
// trips policy and lets a user (or their manager) learn from the specific
// feedback attached to each decision.

function DecisionBadge({ request }: { request: ApprovalRequest }) {
  const decision = request.admin_decision ?? (request.status === 'PENDING' ? 'PENDING' : request.status);
  const styles: Record<string, string> = {
    APPROVED: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
    REJECTED: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
    PENDING: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
    EXPIRED: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  };
  const label = decision === 'APPROVED' ? 'Approved' : decision === 'REJECTED' ? 'Rejected' : decision;
  return <Badge className={`text-xs font-semibold ${styles[decision] ?? styles.EXPIRED}`}>{label}</Badge>;
}

export function UserApprovalHistory() {
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState<string>('');

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('approval_requests')
        .select('*')
        .eq('organization_id', 'default-org')
        .order('created_at', { ascending: false });
      setRequests((data as ApprovalRequest[]) ?? []);
      setLoading(false);
    };
    load();

    const channel = supabase
      .channel('user_history_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'approval_requests' }, load)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const users = useMemo(
    () => [...new Set(requests.map((r) => r.user_id))].sort(),
    [requests],
  );

  // Derive the active user during render (no state-in-effect): honor an explicit
  // selection when it's still valid, otherwise fall back to the first user.
  const activeUser = selectedUser && users.includes(selectedUser) ? selectedUser : (users[0] ?? '');

  const userRequests = useMemo(
    () => requests.filter((r) => r.user_id === activeUser),
    [requests, activeUser],
  );

  const summary = useMemo(() => {
    const approved = userRequests.filter((r) => (r.admin_decision ?? r.status) === 'APPROVED').length;
    const rejected = userRequests.filter((r) => (r.admin_decision ?? r.status) === 'REJECTED').length;
    const pending = userRequests.filter((r) => r.status === 'PENDING').length;
    return { approved, rejected, pending, total: userRequests.length };
  }, [userRequests]);

  if (loading) {
    return (
      <div className="space-y-3">
        <h2 className="text-xl font-bold">User Approval History</h2>
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    );
  }

  if (users.length === 0) {
    return (
      <div className="space-y-3">
        <h2 className="text-xl font-bold">User Approval History</h2>
        <p className="text-sm text-muted-foreground">
          No approval requests yet. History appears once users submit flagged prompts.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">User Approval History</h2>
          <p className="text-sm text-muted-foreground">
            What each user submitted, how it was decided, and the feedback they received.
          </p>
        </div>
        <select
          value={activeUser}
          onChange={(e) => setSelectedUser(e.target.value)}
          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
        >
          {users.map((u) => (
            <option key={u} value={u}>{u}</option>
          ))}
        </select>
      </div>

      {/* Per-user summary */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-md bg-muted/40 p-3 text-center">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Total</p>
          <p className="text-xl font-bold tabular-nums">{summary.total}</p>
        </div>
        <div className="rounded-md bg-green-500/10 p-3 text-center">
          <p className="text-[10px] uppercase tracking-wide text-green-600 dark:text-green-400">Approved</p>
          <p className="text-xl font-bold tabular-nums text-green-600 dark:text-green-400">{summary.approved}</p>
        </div>
        <div className="rounded-md bg-red-500/10 p-3 text-center">
          <p className="text-[10px] uppercase tracking-wide text-red-600 dark:text-red-400">Rejected</p>
          <p className="text-xl font-bold tabular-nums text-red-600 dark:text-red-400">{summary.rejected}</p>
        </div>
        <div className="rounded-md bg-yellow-500/10 p-3 text-center">
          <p className="text-[10px] uppercase tracking-wide text-yellow-600 dark:text-yellow-400">Pending</p>
          <p className="text-xl font-bold tabular-nums text-yellow-600 dark:text-yellow-400">{summary.pending}</p>
        </div>
      </div>

      {/* Decision timeline */}
      <div className="space-y-2">
        {userRequests.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-muted-foreground">
                {r.risk_category.replace(/_/g, ' ')} · score {r.risk_score}/100
              </span>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {new Date(r.created_at).toLocaleDateString()}
                </span>
                <DecisionBadge request={r} />
              </div>
            </div>
            <p className="mb-2 text-sm text-foreground/90">{r.risk_reason}</p>
            {r.admin_feedback ? (
              <div className="rounded-md border-l-2 border-primary/50 bg-muted/40 p-2.5 text-sm">
                <p className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Admin Feedback
                </p>
                <p className="text-foreground/90">{r.admin_feedback}</p>
              </div>
            ) : r.status === 'PENDING' ? (
              <p className="text-xs italic text-muted-foreground">Awaiting admin review…</p>
            ) : null}
          </Card>
        ))}
      </div>
    </div>
  );
}
