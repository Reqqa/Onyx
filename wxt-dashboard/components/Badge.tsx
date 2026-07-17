export function Badge({ text, cls }: { text: string; cls: string }) {
  return (
    <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium border ${cls}`}>{text}</span>
  );
}
