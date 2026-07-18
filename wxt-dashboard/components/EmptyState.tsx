export function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-card/30 p-10 text-center">
      <p className="text-xs tracking-tight text-muted-foreground/60">No records</p>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
