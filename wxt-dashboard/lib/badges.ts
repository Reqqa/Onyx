export const riskBadge: Record<string, string> = {
  CRITICAL: 'bg-red-500/10 text-red-400 border-red-500/30',
  HIGH: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
  MEDIUM: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30',
  LOW: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
};

export const actionBadge: Record<string, { label: string; cls: string }> = {
  auto_allowed: { label: 'Auto-Allowed', cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' },
  send_anyway: { label: '🚩 Sent Anyway', cls: 'bg-red-500/10 text-red-400 border-red-500/30' },
  modify: { label: 'Modified', cls: 'bg-sky-500/10 text-sky-400 border-sky-500/30' },
  cancel: { label: 'Blocked', cls: 'bg-slate-500/10 text-slate-300 border-slate-500/30' },
};
