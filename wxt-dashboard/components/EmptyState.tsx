export function EmptyState({ text }: { text: string }) {
  return (
    <div className="text-center border border-dashed border-slate-800 rounded-xl p-12 text-slate-500">
      {text}
    </div>
  );
}
