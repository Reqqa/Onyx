"use client";

import { useState } from 'react';
import type { PromptInterception } from '@/lib/types';
import { riskBadge, actionBadge } from '@/lib/badges';
import { Badge } from '@/components/Badge';

export function InterceptionList({ interceptions }: { interceptions: PromptInterception[] }) {
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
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
  );
}
