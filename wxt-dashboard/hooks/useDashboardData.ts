import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/utils/supabase';
import type { PrivacyBreachLog, PromptInterception } from '@/lib/types';

// How long a live-arrived row stays "flashed" before the highlight clears.
const FLASH_MS = 2200;

export function useDashboardData() {
  const [breaches, setBreaches] = useState<PrivacyBreachLog[]>([]);
  const [interceptions, setInterceptions] = useState<PromptInterception[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  // IDs of rows that just arrived via the realtime subscription — used to
  // briefly highlight them in the list so live updates are visible.
  const [flashIds, setFlashIds] = useState<Set<string | number>>(new Set());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  function flash(id: string | number) {
    setFlashIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    const t = setTimeout(() => {
      setFlashIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, FLASH_MS);
    timers.current.push(t);
  }

  async function fetchAll() {
    setLoading(true);
    const [breachRes, interceptRes] = await Promise.all([
      supabase.from('privacy_breaches').select('*').order('timestamp', { ascending: false }),
      supabase.from('prompt_interceptions').select('*').order('created_at', { ascending: false }),
    ]);

    const failures: string[] = [];

    if (breachRes.error) {
      console.error('Error fetching breaches:', breachRes.error);
      failures.push(`breach log (${breachRes.error.message})`);
    } else {
      setBreaches((breachRes.data as PrivacyBreachLog[]) || []);
    }

    if (interceptRes.error) {
      console.error('Error fetching interceptions:', interceptRes.error);
      failures.push(`interceptions (${interceptRes.error.message})`);
    } else {
      setInterceptions((interceptRes.data as PromptInterception[]) || []);
    }

    setError(failures.length ? `Could not sync ${failures.join(' and ')}.` : null);
    setLoading(false);
  }

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      const [breachRes, interceptRes] = await Promise.all([
        supabase.from('privacy_breaches').select('*').order('timestamp', { ascending: false }),
        supabase.from('prompt_interceptions').select('*').order('created_at', { ascending: false }),
      ]);

      const failures: string[] = [];
      if (breachRes.error) {
        console.error('Error fetching breaches:', breachRes.error);
        failures.push(`breach log (${breachRes.error.message})`);
      } else {
        setBreaches((breachRes.data as PrivacyBreachLog[]) || []);
      }

      if (interceptRes.error) {
        console.error('Error fetching interceptions:', interceptRes.error);
        failures.push(`interceptions (${interceptRes.error.message})`);
      } else {
        setInterceptions((interceptRes.data as PromptInterception[]) || []);
      }

      setError(failures.length ? `Could not sync ${failures.join(' and ')}.` : null);
      setLoading(false);
    };

    init();

    const channel = supabase
      .channel('onyx-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'privacy_breaches' },
        (payload) => {
          const row = payload.new as PrivacyBreachLog;
          setBreaches((prev) => [row, ...prev]);
          flash(row.id);
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'prompt_interceptions' },
        (payload) => {
          const row = payload.new as PromptInterception;
          setInterceptions((prev) => [row, ...prev]);
          flash(row.id);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'prompt_interceptions' },
        (payload) => {
          const updated = payload.new as PromptInterception;
          setInterceptions((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          flash(updated.id);
        }
      )
      .subscribe();

    const pending = timers.current;
    return () => {
      supabase.removeChannel(channel);
      pending.forEach(clearTimeout);
    };
  }, []);

  // Compliance stats
  const stats = useMemo(() => {
    const total = interceptions.length;
    // "Send Anyway" is gone — the only way a blocked prompt proceeds now is an
    // admin override via the approval queue. Count those as overrides.
    const overrides = interceptions.filter((r) => r.approval_status === 'APPROVED').length;
    // Blocked = user canceled at the modal, or an admin rejected the request.
    const blocked = interceptions.filter(
      (r) =>
        r.approval_status !== 'APPROVED' &&
        (r.user_action === 'cancel' || r.approval_status === 'REJECTED')
    ).length;
    // Both "modify" (manual edit) and "rewrite" (one-click sanitize) are the
    // user fixing the prompt in response to the warning — count them together.
    const modified = interceptions.filter(
      (r) => r.user_action === 'modify' || r.user_action === 'rewrite'
    ).length;
    const decided = overrides + blocked + modified;
    const complianceRate = decided > 0 ? Math.round(((blocked + modified) / decided) * 100) : 100;
    // Unresolved high-severity exposure: HIGH/CRITICAL prompts still awaiting an
    // admin decision, or MEDIUM+ prompts intercepted but never resolved.
    const threats = interceptions.filter(
      (r) =>
        (r.risk_classification === 'HIGH' || r.risk_classification === 'CRITICAL') &&
        (r.approval_status === 'PENDING' ||
          (r.approval_status == null && r.user_action == null))
    ).length;
    return { total, overrides, blocked, modified, complianceRate, threats };
  }, [interceptions]);

  return { breaches, interceptions, loading, error, stats, fetchAll, flashIds };
}
