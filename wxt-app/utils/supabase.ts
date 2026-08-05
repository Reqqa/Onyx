import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.WXT_SUPABASE_URL;
const supabaseKey = import.meta.env.WXT_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.warn('[Onyx] Supabase environment variables are missing.');
}

export const supabase = createClient(supabaseUrl || '', supabaseKey || '');

// ============================================================
// Approval Workflow Functions
// ============================================================

export async function getPendingApprovals(userId: string) {
  return supabase
    .from('approval_requests')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
}

export function subscribeToApprovalUpdates(
  userId: string,
  callback: (record: any) => void,
) {
  return supabase
    .channel(`approval_updates_${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'approval_requests',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (payload.new?.admin_decision !== null) {
          callback(payload.new);
        }
      },
    )
    .subscribe();
}

export async function acknowledgeApprovalDecision(approvalId: string) {
  return supabase
    .from('approval_requests')
    .update({
      user_acknowledged: true,
      user_acknowledged_at: new Date().toISOString(),
    })
    .eq('id', approvalId);
}
