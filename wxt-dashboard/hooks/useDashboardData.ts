import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/utils/supabase';
import type { PrivacyBreachLog, PromptInterception } from '@/lib/types';

export function useDashboardData() {
  const [breaches, setBreaches] = useState<PrivacyBreachLog[]>([]);
  const [interceptions, setInterceptions] = useState<PromptInterception[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  async function fetchAll() {
    setLoading(true);
    const [breachRes, interceptRes] = await Promise.all([
      supabase.from('privacy_breaches').select('*').order('timestamp', { ascending: false }),
      supabase.from('prompt_interceptions').select('*').order('created_at', { ascending: false }),
    ]);

    if (breachRes.error) console.error('Error fetching breaches:', breachRes.error);
    else setBreaches((breachRes.data as PrivacyBreachLog[]) || []);

    if (interceptRes.error) console.error('Error fetching interceptions:', interceptRes.error);
    else setInterceptions((interceptRes.data as PromptInterception[]) || []);

    setLoading(false);
  }

  useEffect(() => {
    fetchAll();

    const channel = supabase
      .channel('onyx-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'privacy_breaches' },
        (payload) => setBreaches((prev) => [payload.new as PrivacyBreachLog, ...prev])
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'prompt_interceptions' },
        (payload) => setInterceptions((prev) => [payload.new as PromptInterception, ...prev])
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'prompt_interceptions' },
        (payload) => {
          const updated = payload.new as PromptInterception;
          setInterceptions((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Compliance stats
  const stats = useMemo(() => {
    const total = interceptions.length;
    const overrides = interceptions.filter((r) => r.user_action === 'send_anyway').length;
    const blocked = interceptions.filter((r) => r.user_action === 'cancel').length;
    const modified = interceptions.filter((r) => r.user_action === 'modify').length;
    const decided = overrides + blocked + modified;
    const complianceRate = decided > 0 ? Math.round(((blocked + modified) / decided) * 100) : 100;
    return { total, overrides, blocked, modified, complianceRate };
  }, [interceptions]);

  return { breaches, interceptions, loading, stats, fetchAll };
}
