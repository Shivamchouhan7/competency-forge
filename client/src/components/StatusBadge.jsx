export default function StatusBadge({ status }) {
  const styles = {
    Strong: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    'Needs work': 'bg-amber-50 text-amber-800 ring-amber-200',
    Critical: 'bg-red-50 text-red-700 ring-red-200'
  };

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${styles[status] || 'bg-slate-100 text-slate-600 ring-slate-200'}`}>
      {status}
    </span>
  );
}
