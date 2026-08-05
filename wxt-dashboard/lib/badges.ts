// Risk badge styling. CRITICAL is intentionally rendered as a solid, filled
// chip so it is unmistakably distinct from HIGH's outlined-orange treatment —
// adjacent severities must be distinguishable by more than a similar hue.
export const riskBadge: Record<string, string> = {
  CRITICAL: 'bg-red-600 text-white border-red-400',
  HIGH: 'bg-orange-500/15 text-orange-300 border-orange-500/50',
  MEDIUM: 'bg-yellow-500/15 text-yellow-200 border-yellow-500/50',
  LOW: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50',
};

// Left accent-bar color per severity (solid, for dense log rows).
export const riskBar: Record<string, string> = {
  CRITICAL: 'bg-red-500',
  HIGH: 'bg-orange-500',
  MEDIUM: 'bg-yellow-500',
  LOW: 'bg-emerald-500',
};

export const actionBadge: Record<string, { label: string; cls: string }> = {
  auto_allowed: { label: 'Auto-Allowed', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' },
  send_anyway: { label: '🚩 Sent Anyway', cls: 'bg-red-600 text-white border-red-400' },
  modify: { label: 'Modified', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/40' },
  rewrite: { label: 'Rewritten', cls: 'bg-teal-500/15 text-teal-300 border-teal-500/40' },
  cancel: { label: 'Blocked', cls: 'bg-slate-500/15 text-slate-200 border-slate-500/40' },
};
