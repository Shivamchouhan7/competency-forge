import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api, { getErrorMessage } from '../api';
import PageHeading from '../components/PageHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';

const percentage = (score) => `${Math.round(score * 100)}%`;

function progressSentence(row) {
  const diagnostic = row.diagnosticScore;
  const latest = row.latestScore;
  if (diagnostic === null && latest === null) {
    return `${row.topicName} has no diagnostic or latest score yet.`;
  }
  if (diagnostic === null) {
    return `${row.topicName} has no diagnostic score yet; the latest score is ${percentage(latest)}.`;
  }
  if (latest === null) {
    return `${row.topicName} started at ${percentage(diagnostic)}; no later score is available yet.`;
  }
  if (latest > diagnostic) {
    return `${row.topicName} improved from ${percentage(diagnostic)} to ${percentage(latest)}.`;
  }
  if (latest < diagnostic) {
    return `${row.topicName} changed from ${percentage(diagnostic)} to ${percentage(latest)}.`;
  }
  return `${row.topicName} stayed at ${percentage(diagnostic)}.`;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

export default function Progress() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([api.get('/me/progress'), api.get('/me/history')])
      .then(([progress, history]) => {
        if (active) setData({ rows: progress.data, history: history.data });
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [reload]);

  if (loading) return <LoadingState label="Loading your progress…" />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((value) => value + 1)} />;

  const rows = data?.rows || [];
  const history = data?.history || [];
  const chartRows = rows.map((row) => ({
    ...row,
    Diagnostic: (row.diagnosticScore ?? 0) * 100,
    Latest: (row.latestScore ?? 0) * 100
  }));
  const improvements = rows.filter((row) => row.change > 0).length;

  return (
    <div className="page-enter">
      <PageHeading eyebrow="Before and after" title="Your progress" description="Compare your first diagnostic result with your latest test in each topic." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <p className="text-sm font-semibold text-slate-500">Topics with improvement</p>
          <p className="mt-3 text-3xl font-black">{improvements}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <p className="text-sm font-semibold text-slate-500">Topics tracked</p>
          <p className="mt-3 text-3xl font-black">{rows.filter((row) => row.latestScore !== null).length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <p className="text-sm font-semibold text-slate-500">Summary</p>
          <p className="mt-3 text-sm font-bold text-brand">
            {improvements ? `${improvements} topic${improvements === 1 ? '' : 's'} improved since your diagnostic.` : 'Complete a test to establish your baseline.'}
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
        <h2 className="font-extrabold">Diagnostic vs latest mastery</h2>
        <p className="mt-1 text-sm text-slate-500">Null scores appear as zero in the chart.</p>
        {chartRows.length ? (
          <div className="mt-5 h-[360px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows} margin={{ top: 10, right: 12, left: -18, bottom: 45 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="topicName" angle={-18} textAnchor="end" interval={0} height={70} tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} />
                <Tooltip formatter={(value) => `${Number(value).toFixed(1)}%`} />
                <Legend verticalAlign="top" height={36} />
                <Bar dataKey="Diagnostic" fill="#e8a34b" radius={[5, 5, 0, 0]} />
                <Bar dataKey="Latest" fill="#176b5b" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : <EmptyState title="No progress data yet" message="Complete a test to see your progress." />}
      </section>

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
        <h2 className="font-extrabold">Topic-by-topic progress</h2>
        {rows.length ? (
          <ul className="mt-4 space-y-3">
            {rows.map((row) => (
              <li key={row.topicName} className="rounded-xl bg-slate-50 px-4 py-3 text-sm font-medium leading-6 text-slate-700">
                {progressSentence(row)}
              </li>
            ))}
          </ul>
        ) : <EmptyState title="No topic summaries" message="Topic summaries will appear once progress data is available." />}
      </section>

      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-extrabold">Test history</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Phase</th><th className="px-5 py-3">Score %</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.length ? history.map((test) => (
                <tr key={test.testId}>
                  <td className="px-5 py-4">{formatDate(test.date)}</td>
                  <td className="px-5 py-4 capitalize">{test.phase}</td>
                  <td className="px-5 py-4 font-bold">{Math.round(test.scorePct)}%</td>
                </tr>
              )) : (
                <tr><td colSpan="3" className="px-5 py-6 text-center text-slate-500">No tests in your history yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
