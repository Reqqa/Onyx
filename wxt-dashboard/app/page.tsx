"use client";

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/utils/supabase';
import { Database, RefreshCw, ShieldAlert, ShieldCheck, ShieldX, FileWarning, Radar } from 'lucide-react';

// ------------------------------------------------------------
// Types
// ------------------------------------------------------------

interface BreachDetail {
  type: string;
  word: string;
  risk: 'MEDIUM' | 'HIGH';
  confidence: number;
}

interface PrivacyBreachLog {
  id: string | number;
  timestamp: string;
  file_name: string;
  status: 'BREACH_DETECTED' | 'CLEAN';
  total_breaches: number;
  risk_score: 'LOW' | 'MEDIUM' | 'HIGH';
  destination: string;
  breaches: BreachDetail[];
}

interface InterceptIssue {
  type: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  text: string;
  recommendation: string;
  file?: string;
}

interface PromptInterception {
  id: string;
  created_at: string;
  user_id: string;
  source_tool: string;
  prompt_excerpt: string | null;
  prompt_length: number;
  file_names: string[];
  detected_issues: InterceptIssue[];
  total_issues: number;
  risk_classification: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  user_action: 'auto_allowed' | 'send_anyway' | 'modify' | 'cancel' | null;
  is_blocked: boolean;
  decision_at: string | null;
}

// ------------------------------------------------------------
// Badge helpers
// ------------------------------------------------------------

const riskBadge: Record<string, string> = {
  CRITICAL: 'bg-red-500/10 text-red-400 border-red-500/30',
  HIGH: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
  MEDIUM: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30',
  LOW: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
};

const actionBadge: Record<string, { label: string; cls: string }> = {
  auto_allowed: { label: 'Auto-Allowed', cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' },
  send_anyway: { label: '🚩 Sent Anyway', cls: 'bg-red-500/10 text-red-400 border-red-500/30' },
  modify: { label: 'Modified', cls: 'bg-sky-500/10 text-sky-400 border-sky-500/30' },
  cancel: { label: 'Blocked', cls: 'bg-slate-500/10 text-slate-300 border-slate-500/30' },
};

function Badge({ text, cls }: { text: string; cls: string }) {
  return (
    <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium border ${cls}`}>{text}</span>
  );
}

// ------------------------------------------------------------
// Page
// ------------------------------------------------------------

export default function Home() {
  const [tab, setTab] = useState<'interceptions' | 'breaches'>('interceptions');
  const [breaches, setBreaches] = useState<PrivacyBreachLog[]>([]);
  const [interceptions, setInterceptions] = useState<PromptInterception[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [expanded, setExpanded] = useState<string | null>(null);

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

  return (
    <main className="min-h-screen bg-slate-950 text-white p-8 font-sans">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-6">
          <div className="flex items-center gap-3">
            <div className="bg-cyan-500/10 p-2 rounded-lg border border-cyan-500/30 text-cyan-400">
              <Database className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Onyx Control Tower</h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <p className="text-xs text-slate-400 font-mono">Listening Live to Postgres Changes</p>
              </div>
            </div>
          </div>
          <button
            onClick={fetchAll}
            className="flex items-center gap-2 bg-slate-900 border border-slate-800 hover:bg-slate-800 px-4 py-2 rounded-lg transition text-sm cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Force Sync
          </button>
        </div>

        {/* Compliance stat cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatCard icon={<Radar className="w-4 h-4" />} label="Intercepted" value={stats.total} accent="text-cyan-400" />
          <StatCard icon={<ShieldAlert className="w-4 h-4" />} label="Overrides" value={stats.overrides} accent="text-red-400" />
          <StatCard icon={<ShieldX className="w-4 h-4" />} label="Blocked" value={stats.blocked} accent="text-slate-300" />
          <StatCard icon={<FileWarning className="w-4 h-4" />} label="Modified" value={stats.modified} accent="text-sky-400" />
          <StatCard icon={<ShieldCheck className="w-4 h-4" />} label="Compliance" value={`${stats.complianceRate}%`} accent={stats.complianceRate >= 70 ? 'text-emerald-400' : 'text-red-400'} />
        </div>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-slate-800">
          <TabButton active={tab === 'interceptions'} onClick={() => setTab('interceptions')}>
            Prompt Interceptions ({interceptions.length})
          </TabButton>
          <TabButton active={tab === 'breaches'} onClick={() => setTab('breaches')}>
            File Breach Log ({breaches.length})
          </TabButton>
        </div>

        {/* Content */}
        {loading && interceptions.length === 0 && breaches.length === 0 ? (
          <p className="text-center text-slate-500 py-12">Querying Supabase...</p>
        ) : tab === 'interceptions' ? (
          interceptions.length === 0 ? (
            <EmptyState text="No prompts intercepted yet. Type a risky prompt in ChatGPT / Claude / Gemini with the extension running." />
          ) : (
            <div className="grid gap-3">
              {interceptions.map((log) => (
                <div
                  key={log.id}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-4 transition-all hover:border-slate-700 cursor-pointer"
                  onClick={() => setExpanded(expanded === log.id ? null : log.id)}
                >
                  <div className="flex justify-between items-center gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold">{log.user_id}</span>
                        <Badge text={log.risk_classification} cls={riskBadge[log.risk_classification] ?? riskBadge.LOW} />
                        {log.user_action ? (
                          <Badge text={actionBadge[log.user_action]?.label ?? log.user_action} cls={actionBadge[log.user_action]?.cls ?? ''} />
                        ) : (
                          <Badge text="Pending" cls="bg-slate-500/10 text-slate-400 border-slate-600/30" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1 truncate">
                        To: <span className="text-slate-300 font-medium">{log.source_tool}</span>
                        {' • '}{new Date(log.created_at).toLocaleString()}
                        {log.file_names?.length > 0 && <> {' • '}📎 {log.file_names.join(', ')}</>}
                      </p>
                      {log.prompt_excerpt && (
                        <p className="text-xs text-slate-400 mt-1 font-mono truncate">
                          “{log.prompt_excerpt.slice(0, 120)}{log.prompt_excerpt.length > 120 ? '…' : ''}”
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs text-slate-500">Issues</div>
                      <div className={`text-lg font-bold ${log.total_issues > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                        {log.total_issues}
                      </div>
                    </div>
                  </div>

                  {expanded === log.id && log.detected_issues?.length > 0 && (
                    <div className="mt-3 border-t border-slate-800 pt-3 grid gap-2">
                      {log.detected_issues.map((issue, i) => (
                        <div key={i} className="text-xs flex items-start gap-2">
                          <Badge text={issue.severity} cls={riskBadge[issue.severity] ?? riskBadge.LOW} />
                          <div className="min-w-0">
                            <span className="text-slate-300 font-medium">{issue.type}</span>
                            <span className="text-slate-500"> — </span>
                            <span className="text-slate-400 font-mono break-all">{issue.text}</span>
                            {issue.file && <span className="text-indigo-300"> (📎 {issue.file})</span>}
                            <div className="text-sky-300/80">{issue.recommendation}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        ) : breaches.length === 0 ? (
          <EmptyState text="No breaches detected yet." />
        ) : (
          <div className="grid gap-4">
            {breaches.map((log) => (
              <div key={log.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex justify-between items-center transition-all hover:border-slate-700">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{log.file_name || 'Network Scan'}</span>
                    <Badge
                      text={log.status}
                      cls={log.status === 'BREACH_DETECTED'
                        ? 'bg-red-500/10 text-red-400 border-red-500/20'
                        : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'}
                    />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Sent to: <span className="text-slate-300 font-medium">{log.destination || 'Unknown'}</span> • {new Date(log.timestamp).toLocaleString()}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Risk Score</div>
                  <div className={`text-sm font-bold ${log.risk_score === 'HIGH' ? 'text-red-400' : 'text-yellow-400'}`}>
                    {log.risk_score}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

function StatCard({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: number | string; accent: string }) {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
      <div className={`flex items-center gap-2 text-xs text-slate-400`}>
        <span className={accent}>{icon}</span>
        {label}
      </div>
      <div className={`text-2xl font-bold mt-1 ${accent}`}>{value}</div>
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition cursor-pointer ${
        active ? 'border-cyan-400 text-cyan-400' : 'border-transparent text-slate-400 hover:text-slate-200'
      }`}
    >
      {children}
    </button>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="text-center border border-dashed border-slate-800 rounded-xl p-12 text-slate-500">
      {text}
    </div>
  );
}
