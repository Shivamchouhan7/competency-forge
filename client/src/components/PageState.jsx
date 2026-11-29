export function LoadingState({ label = 'Loading your workspace…' }) {
  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center gap-4 text-center">
      <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-emerald-100 border-t-brand" />
      <p className="text-sm font-medium text-slate-500">{label}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-rose-800">
      <p className="font-semibold">We couldn’t load this page.</p>
      <p className="mt-1 text-sm">{message}</p>
      {onRetry && (
        <button className="mt-3 text-sm font-bold underline" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, message }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
      <p className="font-semibold text-ink">{title}</p>
      <p className="mt-1 text-sm text-muted">{message}</p>
    </div>
  );
}
