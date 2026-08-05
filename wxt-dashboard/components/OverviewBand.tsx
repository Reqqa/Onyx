import { Card } from '@/components/ui/card';
import { ComplianceGauge } from '@/components/ComplianceGauge';
import { InfoTip } from '@/components/InfoTip';

// Compact overview: the System Posture summary and the four KPI values packed
// into ONE dense horizontal band on desktop (Guardz/SolarWinds style), instead
// of a tall posture panel stacked over big half-empty KPI cards. Cells are
// separated by hairlines drawn with the grid gap (gap-px over a bg-border
// backdrop), so the same markup reads cleanly whether it's one row (desktop),
// a full-width posture over a 4-up KPI row (tablet), or a 2×2 (mobile).

type Stats = {
  total: number;
  overrides: number;
  blocked: number;
  modified: number;
  complianceRate: number;
  threats: number;
};

function Kpi({
  label,
  value,
  info,
  tone = 'default',
}: {
  label: string;
  value: number | string;
  info: string;
  tone?: 'default' | 'danger';
}) {
  return (
    <div className="flex flex-col justify-center gap-1 bg-card px-4 py-3">
      <div className="flex items-center gap-1">
        <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
          {label}
        </p>
        <InfoTip label={label} text={info} />
      </div>
      <p
        className={`text-2xl font-bold leading-none tabular-nums ${
          tone === 'danger' ? 'text-red-400' : 'text-foreground'
        }`}
      >
        {value}
      </p>
    </div>
  );
}

export function OverviewBand({ stats }: { stats: Stats }) {
  const clear = stats.threats === 0;

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="grid grid-cols-2 gap-px bg-border md:grid-cols-4 lg:grid-cols-6">
        {/* Posture cell — gauge + headline + compliance line, tight. */}
        <div className="relative col-span-2 flex items-center gap-3 bg-card px-4 py-3 md:col-span-4 lg:col-span-2">
          <div
            className="onyx-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(120%_120%_at_100%_0%,black,transparent_70%)]"
            aria-hidden="true"
          />
          <ComplianceGauge value={stats.complianceRate} size={72} />
          <div className="relative min-w-0">
            <div className="flex items-center gap-1">
              <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
                System Posture
              </p>
              <InfoTip
                label="System Posture"
                text="Reflects unresolved HIGH/CRITICAL prompts still awaiting admin review — the count shown is the live threat exposure."
              />
            </div>
            <p
              className={`mt-1 text-xl font-bold leading-none ${
                clear ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {clear ? 'ALL CLEAR' : `${stats.threats} ACTIVE THREAT${stats.threats > 1 ? 'S' : ''}`}
            </p>
            <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
              <span>
                <span className="tabular-nums text-foreground/80">{stats.complianceRate}%</span> compliant
                {' · '}
                <span className="tabular-nums text-foreground/80">{stats.total}</span> intercepted
              </span>
              <InfoTip
                label="Compliance"
                text="Share of flagged prompts where the user followed the warning (blocked or modified) instead of overriding it."
              />
            </p>
          </div>
        </div>

        {/* KPI cells — value vertically centered, prominent, no dead corners. */}
        <Kpi
          label="Intercepted"
          value={stats.total}
          info="Prompts the extension flagged and paused before they were sent to an AI tool."
        />
        <Kpi
          label="Overrides"
          value={stats.overrides}
          tone={stats.overrides > 0 ? 'danger' : 'default'}
          info="Times an admin approved a blocked high-risk prompt after reviewing it in the approval queue."
        />
        <Kpi
          label="Blocked"
          value={stats.blocked}
          info="Prompts stopped for good — canceled by the user at the modal, or rejected by an admin."
        />
        <Kpi
          label="Modified"
          value={stats.modified}
          info="Times a user edited a flagged prompt before sending, based on the warning."
        />
      </div>
    </Card>
  );
}
