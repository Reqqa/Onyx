"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export type SelectOption = { value: string; label: string };

// One quiet dropdown in the toolbar row: a muted dimension label inside the
// trigger ("Risk · All") so the control is self-describing without a separate
// visible label element. Replaces the old always-exposed chip groups.
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  className?: string;
}) {
  return (
    <Select items={options} value={value} onValueChange={(v: string | null) => onChange(v || value)}>
      <SelectTrigger size="sm" aria-label={label} className={`text-xs ${className ?? ''}`}>
        <span className="text-muted-foreground">{label}</span>
        <span className="text-muted-foreground/50" aria-hidden="true">·</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="text-xs">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
