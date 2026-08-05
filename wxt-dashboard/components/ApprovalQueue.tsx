'use client';

import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/utils/supabase';
import { ApprovalRequest, RiskCategory } from '@/lib/types';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApprovalDecisionForm } from '@/components/ApprovalDecisionForm';

const RISK_CATEGORY_COLORS: Record<RiskCategory, string> = {
  DATA_SENSITIVITY:   'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  POLICY_VIOLATION:   'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  PERM_VIOLATION:     'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  CREDENTIAL_EXPOSURE:'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  PII_EXPOSURE:       'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  UNCLASSIFIED:       'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

const STATUS_FILTER_OPTIONS = ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'] as const;

function isUrgent(expiresAt: string): boolean {
  return new Date(expiresAt).getTime() - Date.now() < 24 * 60 * 60 * 1000;
}

export function ApprovalQueue() {
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('PENDING');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [selectedApproval, setSelectedApproval] = useState<ApprovalRequest | null>(null);

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    let query = supabase
      .from('approval_requests')
      .select('*')
      .eq('organization_id', 'default-org')
      .order('created_at', { ascending: false });

    if (statusFilter) query = query.eq('status', statusFilter);
    if (categoryFilter) query = query.eq('risk_category', categoryFilter);

    const { data, error } = await query;
    if (error) {
      setQueryError(error.message);
    } else {
      setApprovals(data ?? []);
      setQueryError(null);
    }
    setLoading(false);
  }, [statusFilter, categoryFilter]);

  useEffect(() => {
    loadApprovals();
    const channel = supabase
      .channel('approval_queue_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'approval_requests' }, loadApprovals)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadApprovals]);

  const pendingCount = approvals.filter(a => a.status === 'PENDING').length;
  const urgentCount = approvals.filter(a => a.status === 'PENDING' && isUrgent(a.expires_at)).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">Approval Queue</h2>
          <p className="text-sm text-muted-foreground">
            {pendingCount} pending
            {urgentCount > 0 && (
              <span className="ml-2 text-red-500">· {urgentCount} urgent (expiring soon)</span>
            )}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadApprovals} disabled={loading}>
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
        >
          {STATUS_FILTER_OPTIONS.map(s => (
            <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>
          ))}
          <option value="">All Statuses</option>
        </select>
        <select
          value={categoryFilter}
          onChange={e => setCategoryFilter(e.target.value)}
          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm"
        >
          <option value="">All Categories</option>
          <option value="CREDENTIAL_EXPOSURE">Credential Exposure</option>
          <option value="PII_EXPOSURE">PII Exposure</option>
          <option value="DATA_SENSITIVITY">Data Sensitivity</option>
          <option value="POLICY_VIOLATION">Policy Violation</option>
          <option value="PERM_VIOLATION">Permission Violation</option>
        </select>
      </div>

      {loading ? (
        <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
      ) : queryError ? (
        <div className="py-8 text-center text-sm text-red-500">
          Failed to load approvals: {queryError}
        </div>
      ) : approvals.length === 0 ? (
        <div className="py-8 text-center text-sm text-muted-foreground">
          No approvals match the current filters.
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Risk Category</TableHead>
              <TableHead>Score</TableHead>
              <TableHead>Submitted</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {approvals.map(approval => (
              <TableRow key={approval.id}>
                <TableCell className="font-medium text-sm">{approval.user_id}</TableCell>
                <TableCell>
                  <Badge className={`text-xs font-semibold ${RISK_CATEGORY_COLORS[approval.risk_category]}`}>
                    {approval.risk_category.replace(/_/g, ' ')}
                  </Badge>
                </TableCell>
                <TableCell>
                  <span className={`font-bold tabular-nums ${approval.risk_score >= 70 ? 'text-red-500' : approval.risk_score >= 50 ? 'text-orange-500' : 'text-yellow-500'}`}>
                    {approval.risk_score}
                  </span>
                  <span className="text-muted-foreground text-xs">/100</span>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {new Date(approval.created_at).toLocaleDateString()}
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <span className={`text-xs font-medium ${
                      approval.status === 'APPROVED' ? 'text-green-500' :
                      approval.status === 'REJECTED' ? 'text-red-500' :
                      approval.status === 'EXPIRED'  ? 'text-muted-foreground' :
                      'text-yellow-500'
                    }`}>
                      {approval.status}
                    </span>
                    {approval.status === 'PENDING' && isUrgent(approval.expires_at) && (
                      <span className="text-[10px] text-red-500 font-semibold">URGENT</span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  {approval.status === 'PENDING' ? (
                    <Button size="sm" onClick={() => setSelectedApproval(approval)}>
                      Review
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setSelectedApproval(approval)}>
                      View
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {selectedApproval && (
        <ApprovalDecisionForm
          approval={selectedApproval}
          onClose={() => setSelectedApproval(null)}
          onDecisionMade={() => {
            setSelectedApproval(null);
            loadApprovals();
          }}
        />
      )}
    </div>
  );
}
