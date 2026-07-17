import type { PrivacyBreachLog } from '@/lib/types';
import { Badge } from '@/components/Badge';

export function BreachList({ breaches }: { breaches: PrivacyBreachLog[] }) {
  return (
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
  );
}
