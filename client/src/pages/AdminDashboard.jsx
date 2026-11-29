import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api, { getErrorMessage } from '../api';
import PageHeading from '../components/PageHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';
import StatCard from '../components/StatCard';

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([api.get('/admin/cohort'), api.get('/admin/question-stats')])
      .then(([cohort, stats]) => {
        if (active) setData({ cohort: cohort.data, stats: stats.data });
      })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  if (loading) return <LoadingState label="Loading cohort analytics…" />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((value) => value + 1)} />;

  const cohort = data?.cohort || [];
  const stats = data?.stats || [];
  const belowTarget = cohort.reduce((sum, topic) => sum + topic.learnersBelowTarget, 0);
  const lowestMastery = [...cohort].sort((a, b) => a.averageMastery - b.averageMastery).slice(0, 3);

  return (
    <div className="page-enter">
      <PageHeading eyebrow="Admin workspace" title="Cohort analytics" description="Monitor topic mastery and question performance across learners." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Topics tracked" value={cohort.length} note="Across the learning taxonomy" />
        <StatCard label="Below-target topic counts" value={belowTarget} note="Summed across topic-level cohort figures" accent="amber" />
        <StatCard label="Questions with activity" value={stats.filter((item) => item.attempts > 0).length} note={`${stats.length} questions in analytics`} accent="blue" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
          <h2 className="font-extrabold">Average mastery by topic</h2>
          <p className="mt-1 text-sm text-slate-500">Average learner mastery across the cohort</p>
          {cohort.length ? (
            <div className="mt-4 h-[330px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cohort.map((row) => ({ ...row, averageMasteryPct: row.averageMastery * 100 }))} margin={{ top: 10, right: 12, left: -12, bottom: 40 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="topicName" angle={-16} textAnchor="end" interval={0} height={60} tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} />
                  <Tooltip formatter={(value) => `${Number(value).toFixed(1)}%`} />
                  <Bar dataKey="averageMasteryPct" name="Average mastery" fill="#176b5b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No cohort data" message="Learner mastery will appear after tests are completed." />}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
          <h2 className="font-extrabold">Lowest cohort mastery</h2>
          <p className="mt-1 text-sm text-slate-500">Topics with the lowest average scores</p>
          <div className="mt-5 space-y-4">
            {lowestMastery.map((topic, index) => (
              <div key={topic.topicName} className="flex items-center gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-xs font-black text-amber-700">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-2 text-sm"><span className="truncate font-bold">{topic.topicName}</span><span className="font-extrabold">{Math.round(topic.averageMastery * 100)}%</span></div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.min(100, topic.averageMastery * 100)}%` }} /></div>
                  <p className="mt-1 text-xs text-slate-400">{topic.learnersBelowTarget} learner{topic.learnersBelowTarget === 1 ? '' : 's'} below target</p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-5 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
            Gap ranking isn’t available from the current cohort response: it provides average mastery and learner counts, but not target values.
          </p>
        </section>
      </div>

      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-extrabold">Question performance</h2></div>
        {stats.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Question</th><th className="px-5 py-3">Attempts</th><th className="px-5 py-3">Accuracy</th><th className="px-5 py-3">Avg. time</th><th className="px-5 py-3">Most chosen wrong</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {stats.map((item) => (
                  <tr key={item.questionId}>
                    <td className="max-w-[440px] px-5 py-4"><p className="line-clamp-2 font-semibold">{item.stem}</p></td>
                    <td className="px-5 py-4">{item.attempts}</td>
                    <td className="px-5 py-4 font-bold">{Math.round(item.accuracy * 100)}%</td>
                    <td className="px-5 py-4">{Math.round(item.avgTimeMs)} ms</td>
                    <td className="px-5 py-4">{item.mostChosenWrongIndex === null ? '—' : `Option ${String.fromCharCode(65 + item.mostChosenWrongIndex)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="p-5"><EmptyState title="No question statistics" message="Question activity will appear here after learners answer tests." /></div>}
      </section>
    </div>
  );
}
