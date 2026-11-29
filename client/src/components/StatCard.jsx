export default function StatCard({ label, value, note, accent = 'emerald' }) {
  const accentClasses = {
    emerald: 'bg-emerald-50 text-brand',
    amber: 'bg-amber-50 text-amber-700',
    blue: 'bg-sky-50 text-sky-700',
    rose: 'bg-rose-50 text-rose-700'
  };

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-slate-500">{label}</p>
        <span className={`h-2.5 w-2.5 rounded-full ${accentClasses[accent] || accentClasses.emerald}`} />
      </div>
      <p className="mt-4 text-3xl font-black tracking-tight text-ink">{value}</p>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </article>
  );
}
