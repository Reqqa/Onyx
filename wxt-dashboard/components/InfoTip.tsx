"use client";

import { Info } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// Quiet, keyboard-reachable info affordance. The trigger is a real focusable
// button and carries the full explanation as its accessible name, so screen
// reader users get the copy without needing the visual tooltip to open.
export function InfoTip({ label, text }: { label: string; text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<button type="button" />}
        aria-label={`${label}: ${text}`}
        className="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground/50 transition-colors hover:text-muted-foreground focus-visible:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
      >
        <Info className="size-3" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent className="max-w-56 text-pretty">{text}</TooltipContent>
    </Tooltip>
  );
}
