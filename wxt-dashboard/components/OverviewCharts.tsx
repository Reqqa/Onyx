"use client";

import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts';
import type { PromptInterception, PrivacyBreachLog } from '@/lib/types';
import { Card } from '@/components/ui/card';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';

// Overview row: three small display-only panels computed live from the FULL
// loaded dataset for the ACTIVE tab (interceptions or breaches) — posture, not
// a filtered view. Always full-strength; no selection state or interactivity.
// The three panel shapes are parameterized (risk bars / status donut / activity
// histogram) so both datasets reuse the same cards and styling.

// Severity fills — same hues as lib/badges riskBar (tailwind 500 steps).
const RISK_COLORS: Record<string, string> = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#eab308',
  LOW: '#10b981',
};

// Breach status fills — same semantics as lib/badges (breach red, clean green).
const STATUS_COLORS = {
  BREACH_DETECTED: '#ef4444',
  CLEAN: '#10b981',
} as const;

// Action fills — same hue families as lib/badges actionBadge. Ordered so the
// red (Sent Anyway) segment never sits beside the emerald (Auto-Allowed) one.
const ACTION_SERIES: { key: string; label: string; color: string }[] = [
  { key: 'auto_allowed', label: 'Auto-Allowed', color: '#10b981' },
  { key: 'modify', label: 'Modified', color: '#0ea5e9' },
  { key: 'send_anyway', label: 'Sent Anyway', color: '#ef4444' },
  { key: 'cancel', label: 'Blocked', color: '#94a3b8' },
  { key: 'pending', label: 'Pending', color: '#475569' },
];

const RISK_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
// Breaches only carry three tiers — no CRITICAL.
const BREACH_RISK_ORDER = ['HIGH', 'MEDIUM', 'LOW'] as const;
const DAYS = 14;
const DAY_MS = 86_400_000;

type RiskDatum = { label: string; count: number; fill: string };
type DonutDatum = { key: string; label: string; value: number; color: string };
type ActivityDatum = { day: string; count: number };

// Real timestamps bucketed by local day, last 14 days incl. today.
function bucketByDay<T>(rows: T[], getDate: (row: T) => string): ActivityDatum[] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const startMs = start.getTime() - (DAYS - 1) * DAY_MS;
  const buckets: ActivityDatum[] = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(startMs + i * DAY_MS);
    return {
      day: d.toLocaleDateString(undefined, { month: 'short', day: '2-digit' }),
      count: 0,
    };
  });
  for (const r of rows) {
    const t = new Date(getDate(r));
    t.setHours(0, 0, 0, 0);
    const idx = Math.round((t.getTime() - startMs) / DAY_MS);
    if (idx >= 0 && idx < DAYS) buckets[idx].count += 1;
  }
  return buckets;
}

function ChartPanel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card className="h-full gap-0 p-3 shadow-none">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {title}
        </p>
        {hint && <span className="text-[10px] text-muted-foreground/60">{hint}</span>}
      </div>
      <div className="mt-2 flex-1">{children}</div>
    </Card>
  );
}

// Horizontal severity/risk-tier breakdown with a static legend.
function RiskBarPanel({ title, data, valueLabel }: { title: string; data: RiskDatum[]; valueLabel: string }) {
  const config = { count: { label: valueLabel } } satisfies ChartConfig;
  return (
    <ChartPanel title={title}>
      <ChartContainer config={config} className="aspect-auto h-28 w-full">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 28, bottom: 0, left: 0 }}>
          <XAxis type="number" hide domain={[0, 'dataMax']} allowDecimals={false} />
          <YAxis
            dataKey="label"
            type="category"
            width={72}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 10 }}
          />
          <ChartTooltip cursor={false} content={<ChartTooltipContent hideIndicator />} />
          <Bar dataKey="count" barSize={12} radius={[0, 4, 4, 0]} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.label} fill={d.fill} />
            ))}
            <LabelList dataKey="count" position="right" offset={6} className="fill-foreground" fontSize={11} />
          </Bar>
        </BarChart>
      </ChartContainer>
      <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1">
        {data.map((d) => (
          <span key={d.label} className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
            <span className="size-1.5 rounded-full" style={{ backgroundColor: d.fill }} aria-hidden="true" />
            {d.label}
            <span className="tabular-nums text-foreground/80">{d.count}</span>
          </span>
        ))}
      </div>
    </ChartPanel>
  );
}

// Donut with a static legend; center label = total. Legend lists every series
// (including zero-count ones); the arc only draws slices with a value.
function DonutPanel({
  title,
  data,
  total,
  valueLabel,
}: {
  title: string;
  data: DonutDatum[];
  total: number;
  valueLabel: string;
}) {
  const config = { value: { label: valueLabel } } satisfies ChartConfig;
  const pieData = total > 0 ? data.filter((d) => d.value > 0) : [];
  return (
    <ChartPanel title={title}>
      <div className="flex h-28 items-center gap-3">
        <div className="relative h-full w-28 shrink-0">
          <ChartContainer config={config} className="aspect-auto h-full w-full">
            <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
              <ChartTooltip cursor={false} content={<ChartTooltipContent nameKey="label" hideIndicator />} />
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="label"
                innerRadius="62%"
                outerRadius="90%"
                stroke="var(--card)"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {pieData.map((d) => (
                  <Cell key={d.key} fill={d.color} />
                ))}
              </Pie>
            </PieChart>
          </ChartContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-lg font-bold tabular-nums text-foreground">{total}</span>
            <span className="text-[9px] uppercase tracking-wider text-muted-foreground">total</span>
          </div>
        </div>
        <ul className="min-w-0 flex-1 space-y-1">
          {data.map((d) => (
            <li key={d.key} className="flex items-center gap-1.5 text-[11px]">
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: d.color }} aria-hidden="true" />
              <span className="truncate text-muted-foreground">{d.label}</span>
              <span className="ml-auto tabular-nums text-foreground/80">{d.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </ChartPanel>
  );
}

// Per-day count, last 14 days — bars only, non-interactive.
function ActivityPanel({ data, valueLabel }: { data: ActivityDatum[]; valueLabel: string }) {
  const config = { count: { label: valueLabel, color: 'var(--primary)' } } satisfies ChartConfig;
  return (
    <ChartPanel title="Activity" hint="last 14 days">
      <ChartContainer config={config} className="aspect-auto h-28 w-full">
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
          <CartesianGrid vertical={false} strokeOpacity={0.4} />
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 9 }}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis hide domain={[0, 'dataMax']} allowDecimals={false} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent hideIndicator />} />
          <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
    </ChartPanel>
  );
}

export function OverviewCharts({
  tab,
  interceptions,
  breaches,
}: {
  tab: 'interceptions' | 'breaches';
  interceptions: PromptInterception[];
  breaches: PrivacyBreachLog[];
}) {
  // Both datasets are derived unconditionally (cheap) so realtime inserts on
  // either table keep flowing into whichever chart set is visible.
  const interceptionRisk = useMemo<RiskDatum[]>(
    () =>
      RISK_ORDER.map((risk) => ({
        label: risk,
        count: interceptions.filter((r) => r.risk_classification === risk).length,
        fill: RISK_COLORS[risk],
      })),
    [interceptions]
  );
  const interceptionAction = useMemo<DonutDatum[]>(
    () =>
      ACTION_SERIES.map((s) => ({
        ...s,
        value: interceptions.filter((r) => (r.user_action ?? 'pending') === s.key).length,
      })),
    [interceptions]
  );
  const interceptionActivity = useMemo(() => bucketByDay(interceptions, (r) => r.created_at), [interceptions]);

  const breachRisk = useMemo<RiskDatum[]>(
    () =>
      BREACH_RISK_ORDER.map((risk) => ({
        label: risk,
        count: breaches.filter((b) => b.risk_score === risk).length,
        fill: RISK_COLORS[risk],
      })),
    [breaches]
  );
  const breachStatus = useMemo<DonutDatum[]>(
    () => [
      { key: 'BREACH_DETECTED', label: 'Breach Detected', color: STATUS_COLORS.BREACH_DETECTED, value: breaches.filter((b) => b.status === 'BREACH_DETECTED').length },
      { key: 'CLEAN', label: 'Clean', color: STATUS_COLORS.CLEAN, value: breaches.filter((b) => b.status === 'CLEAN').length },
    ],
    [breaches]
  );
  const breachActivity = useMemo(() => bucketByDay(breaches, (b) => b.timestamp), [breaches]);

  const view =
    tab === 'breaches'
      ? {
          scope: 'File Breach Log',
          riskTitle: 'Breaches by Risk Score',
          riskData: breachRisk,
          donutTitle: 'Breach Status',
          donutData: breachStatus,
          activityData: breachActivity,
          total: breaches.length,
          valueLabel: 'Breaches',
        }
      : {
          scope: 'Prompt Interceptions',
          riskTitle: 'Issues by Risk',
          riskData: interceptionRisk,
          donutTitle: 'Action Breakdown',
          donutData: interceptionAction,
          activityData: interceptionActivity,
          total: interceptions.length,
          valueLabel: 'Interceptions',
        };

  return (
    <section aria-label={`Overview charts — ${view.scope}`} className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        Overview <span className="text-muted-foreground/40">·</span>{' '}
        <span className="text-foreground/80">{view.scope}</span>
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        <RiskBarPanel title={view.riskTitle} data={view.riskData} valueLabel={view.valueLabel} />
        <DonutPanel title={view.donutTitle} data={view.donutData} total={view.total} valueLabel={view.valueLabel} />
        <ActivityPanel data={view.activityData} valueLabel={view.valueLabel} />
      </div>
    </section>
  );
}
