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
import type { DateRange } from '@/lib/filters';
import type { RangeKey } from '@/lib/timeRange';
import { Card } from '@/components/ui/card';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';

const RISK_COLORS: Record<string, string> = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#eab308',
  LOW: '#10b981',
};

const STATUS_COLORS = {
  BREACH_DETECTED: '#ef4444',
  CLEAN: '#10b981',
} as const;

const ACTION_SERIES: { key: string; label: string; color: string }[] = [
  { key: 'auto_allowed', label: 'Auto-Allowed', color: '#10b981' },
  { key: 'modify', label: 'Modified', color: '#0ea5e9' },
  { key: 'send_anyway', label: 'Sent Anyway', color: '#ef4444' },
  { key: 'cancel', label: 'Blocked', color: '#94a3b8' },
  { key: 'pending', label: 'Pending', color: '#475569' },
];

const RISK_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
const BREACH_RISK_ORDER = ['HIGH', 'MEDIUM', 'LOW'] as const;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

type RiskDatum = { label: string; count: number; fill: string };
type DonutDatum = { key: string; label: string; value: number; color: string };
type ActivityDatum = { label: string; count: number };

function inRange(iso: string, range?: DateRange): boolean {
  if (!range) return true;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  if (range.from !== null && t < range.from) return false;
  if (range.to !== null && t > range.to) return false;
  return true;
}

function bucketByDay<T>(rows: T[], getDate: (row: T) => string, days: number): ActivityDatum[] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const startMs = start.getTime() - (days - 1) * DAY_MS;
  const buckets: ActivityDatum[] = Array.from({ length: days }, (_, i) => {
    const d = new Date(startMs + i * DAY_MS);
    return {
      label: d.toLocaleDateString(undefined, { month: 'short', day: '2-digit' }),
      count: 0,
    };
  });
  for (const r of rows) {
    const t = new Date(getDate(r));
    t.setHours(0, 0, 0, 0);
    const idx = Math.round((t.getTime() - startMs) / DAY_MS);
    if (idx >= 0 && idx < days) buckets[idx].count += 1;
  }
  return buckets;
}

function bucketByHour<T>(rows: T[], getDate: (row: T) => string): ActivityDatum[] {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  const startMs = start.getTime() - 23 * HOUR_MS;
  const buckets: ActivityDatum[] = Array.from({ length: 24 }, (_, i) => {
    const d = new Date(startMs + i * HOUR_MS);
    return {
      label: d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
      count: 0,
    };
  });
  for (const r of rows) {
    const t = new Date(getDate(r));
    t.setMinutes(0, 0, 0);
    const idx = Math.round((t.getTime() - startMs) / HOUR_MS);
    if (idx >= 0 && idx < 24) buckets[idx].count += 1;
  }
  return buckets;
}

function bucketByWeek<T>(rows: T[], getDate: (row: T) => string, weeks: number): ActivityDatum[] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const day = start.getDay();
  const diff = start.getDate() - day;
  start.setDate(diff);
  const startMs = start.getTime() - (weeks - 1) * 7 * DAY_MS;
  const buckets: ActivityDatum[] = Array.from({ length: weeks }, (_, i) => {
    const d = new Date(startMs + i * 7 * DAY_MS);
    const dEnd = new Date(d);
    dEnd.setDate(dEnd.getDate() + 6);
    return {
      label: `${d.toLocaleDateString(undefined, { month: 'short', day: '2-digit' })}–${dEnd.toLocaleDateString(undefined, { month: 'short', day: '2-digit' })}`,
      count: 0,
    };
  });
  for (const r of rows) {
    const t = new Date(getDate(r));
    t.setHours(0, 0, 0, 0);
    const weekIdx = Math.floor((t.getTime() - startMs) / (7 * DAY_MS));
    if (weekIdx >= 0 && weekIdx < weeks) buckets[weekIdx].count += 1;
  }
  return buckets;
}

function getRangeCaption(rangeKey: RangeKey | undefined, range?: DateRange): string {
  switch (rangeKey) {
    case '1h':
      return 'last hour';
    case 'today':
      return 'today';
    case '7d':
      return 'last 7 days';
    case '30d':
      return 'last 30 days';
    case 'custom':
      if (range && range.from !== null && range.to !== null) {
        const fromDate = new Date(range.from);
        const toDate = new Date(range.to);
        return `${fromDate.toLocaleDateString(undefined, { month: 'short', day: '2-digit' })}–${toDate.toLocaleDateString(undefined, { month: 'short', day: '2-digit' })}`;
      }
      return 'custom range';
    default:
      return 'last 14 days';
  }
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

function ActivityPanel({ data, valueLabel, hint }: { data: ActivityDatum[]; valueLabel: string; hint: string }) {
  const config = { count: { label: valueLabel, color: 'var(--primary)' } } satisfies ChartConfig;
  return (
    <ChartPanel title="Activity" hint={hint}>
      <ChartContainer config={config} className="aspect-auto h-28 w-full">
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
          <CartesianGrid vertical={false} strokeOpacity={0.4} />
          <XAxis
            dataKey="label"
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
  interceptionRange,
  interceptionRangeKey,
  breachRange,
  breachRangeKey,
}: {
  tab: 'interceptions' | 'breaches';
  interceptions: PromptInterception[];
  breaches: PrivacyBreachLog[];
  interceptionRange?: DateRange;
  interceptionRangeKey: RangeKey;
  breachRange?: DateRange;
  breachRangeKey: RangeKey;
}) {
  const rangeFiltered = tab === 'breaches' ? breachRange : interceptionRange;
  const rangeKeyFiltered = tab === 'breaches' ? breachRangeKey : interceptionRangeKey;

  const filteredInterceptions = useMemo(
    () => interceptions.filter((r) => inRange(r.created_at, interceptionRange)),
    [interceptions, interceptionRange]
  );

  const filteredBreaches = useMemo(
    () => breaches.filter((b) => inRange(b.timestamp, breachRange)),
    [breaches, breachRange]
  );

  const interceptionRisk = useMemo<RiskDatum[]>(
    () =>
      RISK_ORDER.map((risk) => ({
        label: risk,
        count: filteredInterceptions.filter((r) => r.risk_classification === risk).length,
        fill: RISK_COLORS[risk],
      })),
    [filteredInterceptions]
  );

  const interceptionAction = useMemo<DonutDatum[]>(
    () =>
      ACTION_SERIES.map((s) => ({
        ...s,
        value: filteredInterceptions.filter((r) => (r.user_action ?? 'pending') === s.key).length,
      })),
    [filteredInterceptions]
  );

  const interceptionActivity = useMemo(() => {
    if (interceptionRangeKey === '1h') return bucketByHour(filteredInterceptions, (r) => r.created_at);
    if (interceptionRangeKey === 'today') return bucketByDay(filteredInterceptions, (r) => r.created_at, 1);
    if (interceptionRangeKey === '7d') return bucketByDay(filteredInterceptions, (r) => r.created_at, 7);
    if (interceptionRangeKey === '30d') return bucketByDay(filteredInterceptions, (r) => r.created_at, 30);
    if (interceptionRangeKey === 'custom' && interceptionRange && interceptionRange.from !== null && interceptionRange.to !== null) {
      const spanMs = interceptionRange.to - interceptionRange.from;
      const spanDays = Math.ceil(spanMs / DAY_MS);
      if (spanDays > 60) return bucketByWeek(filteredInterceptions, (r) => r.created_at, Math.ceil(spanDays / 7));
      return bucketByDay(filteredInterceptions, (r) => r.created_at, spanDays);
    }
    return bucketByDay(filteredInterceptions, (r) => r.created_at, 14);
  }, [filteredInterceptions, interceptionRangeKey, interceptionRange]);

  const breachRisk = useMemo<RiskDatum[]>(
    () =>
      BREACH_RISK_ORDER.map((risk) => ({
        label: risk,
        count: filteredBreaches.filter((b) => b.risk_score === risk).length,
        fill: RISK_COLORS[risk],
      })),
    [filteredBreaches]
  );

  const breachStatus = useMemo<DonutDatum[]>(
    () => [
      { key: 'BREACH_DETECTED', label: 'Breach Detected', color: STATUS_COLORS.BREACH_DETECTED, value: filteredBreaches.filter((b) => b.status === 'BREACH_DETECTED').length },
      { key: 'CLEAN', label: 'Clean', color: STATUS_COLORS.CLEAN, value: filteredBreaches.filter((b) => b.status === 'CLEAN').length },
    ],
    [filteredBreaches]
  );

  const breachActivity = useMemo(() => {
    if (breachRangeKey === '1h') return bucketByHour(filteredBreaches, (b) => b.timestamp);
    if (breachRangeKey === 'today') return bucketByDay(filteredBreaches, (b) => b.timestamp, 1);
    if (breachRangeKey === '7d') return bucketByDay(filteredBreaches, (b) => b.timestamp, 7);
    if (breachRangeKey === '30d') return bucketByDay(filteredBreaches, (b) => b.timestamp, 30);
    if (breachRangeKey === 'custom' && breachRange && breachRange.from !== null && breachRange.to !== null) {
      const spanMs = breachRange.to - breachRange.from;
      const spanDays = Math.ceil(spanMs / DAY_MS);
      if (spanDays > 60) return bucketByWeek(filteredBreaches, (b) => b.timestamp, Math.ceil(spanDays / 7));
      return bucketByDay(filteredBreaches, (b) => b.timestamp, spanDays);
    }
    return bucketByDay(filteredBreaches, (b) => b.timestamp, 14);
  }, [filteredBreaches, breachRangeKey, breachRange]);

  const view =
    tab === 'breaches'
      ? {
          scope: 'File Breach Log',
          riskTitle: 'Breaches by Risk Score',
          riskData: breachRisk,
          donutTitle: 'Breach Status',
          donutData: breachStatus,
          activityData: breachActivity,
          total: filteredBreaches.length,
          valueLabel: 'Breaches',
        }
      : {
          scope: 'Prompt Interceptions',
          riskTitle: 'Issues by Risk',
          riskData: interceptionRisk,
          donutTitle: 'Action Breakdown',
          donutData: interceptionAction,
          activityData: interceptionActivity,
          total: filteredInterceptions.length,
          valueLabel: 'Interceptions',
        };

  const rangeCaption = getRangeCaption(rangeKeyFiltered !== 'all' ? rangeKeyFiltered : undefined, rangeFiltered);
  const scopeLabel = rangeKeyFiltered !== 'all' ? `${view.scope} · ${rangeCaption}` : view.scope;

  return (
    <section aria-label={`Overview charts — ${scopeLabel}`} className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        Overview <span className="text-muted-foreground/40">·</span>{' '}
        <span className="text-foreground/80">{scopeLabel}</span>
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        <RiskBarPanel title={view.riskTitle} data={view.riskData} valueLabel={view.valueLabel} />
        <DonutPanel title={view.donutTitle} data={view.donutData} total={view.total} valueLabel={view.valueLabel} />
        <ActivityPanel data={view.activityData} valueLabel={view.valueLabel} hint={rangeCaption} />
      </div>
    </section>
  );
}
