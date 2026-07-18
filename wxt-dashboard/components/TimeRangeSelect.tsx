"use client";

import { useState } from 'react';
import { CalendarRange } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { RANGE_OPTIONS, type RangeKey } from '@/lib/timeRange';
import { FilterSelect } from '@/components/FilterSelect';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const ITEMS = RANGE_OPTIONS.map((o) =>
  o.value === 'custom' ? { value: o.value, label: 'Custom…' } : { value: o.value, label: o.label }
);

// 'YYYY-MM-DD' ↔ local Date (midnight), matching how lib/timeRange.ts parses
// the custom bounds — never UTC, so the picked day is the day that filters.
function parseYmd(s: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return undefined;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fmtYmd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Time-range dropdown for the toolbar row. Picking "Custom…" opens a popover
// with a range calendar plus precise from/to date inputs; while custom is
// active a small companion button shows the chosen bounds and reopens it.
export function TimeRangeSelect({
  value,
  onChange,
  customFrom,
  customTo,
  onCustomFrom,
  onCustomTo,
}: {
  value: RangeKey;
  onChange: (key: RangeKey) => void;
  customFrom: string;
  customTo: string;
  onCustomFrom: (v: string) => void;
  onCustomTo: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);

  const selected: DateRange | undefined =
    customFrom || customTo
      ? { from: parseYmd(customFrom), to: parseYmd(customTo) }
      : undefined;

  return (
    <div className="flex items-center gap-1.5">
      <FilterSelect
        label="Range"
        value={value}
        options={ITEMS}
        onChange={(v) => {
          onChange(v as RangeKey);
          if (v === 'custom') setOpen(true);
        }}
      />
      {value === 'custom' && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs">
                <CalendarRange className="size-3.5 text-muted-foreground" aria-hidden="true" />
                {customFrom || customTo
                  ? `${customFrom || '…'} → ${customTo || '…'}`
                  : 'Pick dates'}
              </Button>
            }
          />
          <PopoverContent align="start" className="w-auto">
            <Calendar
              mode="range"
              defaultMonth={selected?.from ?? new Date()}
              selected={selected}
              onSelect={(range: DateRange | undefined) => {
                onCustomFrom(range?.from ? fmtYmd(range.from) : '');
                onCustomTo(range?.to ? fmtYmd(range.to) : '');
              }}
              numberOfMonths={1}
            />
            <div className="flex items-center gap-2 border-t border-border pt-2.5">
              <label className="sr-only" htmlFor="custom-range-from">From date</label>
              <Input
                id="custom-range-from"
                type="date"
                value={customFrom}
                onChange={(e) => onCustomFrom(e.target.value)}
                className="h-7 text-xs"
              />
              <span className="text-xs text-muted-foreground" aria-hidden="true">→</span>
              <label className="sr-only" htmlFor="custom-range-to">To date</label>
              <Input
                id="custom-range-to"
                type="date"
                value={customTo}
                onChange={(e) => onCustomTo(e.target.value)}
                className="h-7 text-xs"
              />
              <Button
                variant="ghost"
                size="sm"
                className="h-7 shrink-0 text-xs text-muted-foreground"
                onClick={() => {
                  onCustomFrom('');
                  onCustomTo('');
                }}
              >
                Clear
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
