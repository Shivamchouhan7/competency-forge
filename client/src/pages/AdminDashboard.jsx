import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api, { getErrorMessage } from '../api';
import PageHeading from '../components/PageHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';
import StatCard from '../components/StatCard';

const columns = [
  ['topicName', 'Topic'],
  ['stem', 'Question'],
  ['attempts', 'Attempts'],
  ['accuracy', 'Accuracy'],
  ['avgTimeMs', 'Avg. time'],
  ['mostChosenWrongIndex', 'Most chosen wrong']
];

function compareValues(left, right, key) {
  const leftValue = left[key];
  const rightValue = right[key];
  if (leftValue === null || leftValue === undefined) return rightValue === null || rightValue === undefined ? 0 : 1;
  if (rightValue === null || rightValue === undefined) return -1;
  if (typeof leftValue === 'number' && typeof rightValue === 'number') return leftValue - rightValue;
  return String(leftValue).localeCompare(String(rightValue));
}

function SortableHeader({ label, field, sort, onSort }) {
  const active = sort.key === field;
  return (
    <th scope="col" className="px-5 py-3">
      <button onClick={() => onSort(field)} className="whitespace-nowrap font-extrabold hover:text-ink">
        {label}{active ? (sort.direction === 'asc' ? ' ↑' : ' ↓') : ' ↕'}
      </button>
    </th>
  );
}

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [sort, setSort] = useState({ key: 'accuracy', direction: 'asc' });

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
  const biggestGaps = [...cohort].sort((a, b) => b.averageGap - a.averageGap);
  const chartData = cohort.map((topic) => ({
    ...topic,
    averageMasteryPct: topic.averageMastery * 100,
    averageTargetPct: topic.averageTarget * 100
  }));
  const sortedStats = [...stats].sort((left, right) => {
    const leftMissing = left[sort.key] === null || left[sort.key] === undefined;
    const rightMissing = right[sort.key] === null || right[sort.key] === undefined;
    if (leftMissing || rightMissing) {
      return leftMissing === rightMissing ? 0 : leftMissing ? 1 : -1;
    }
    return compareValues(left, right, sort.key) * (sort.direction === 'asc' ? 1 : -1);
  });

  function sortBy(key) {
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc'
    }));
  }

  return (
    <div className="page-enter">
      <PageHeading eyebrow="Admin workspace" title="Cohort analytics" description="Monitor topic mastery, cohort targets, and question performance." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Topics tracked" value={cohort.length} note="Across the learning taxonomy" />
        <StatCard label="Learners below target" value={belowTarget} note="Summed across topic-level cohort counts" accent="amber" />
        <StatCard label="Approved questions" value={stats.length} note={`${stats.filter((item) => item.attempts > 0).length} with learner activity`} accent="blue" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
          <h2 className="font-extrabold">Cohort mastery vs target</h2>
          <p className="mt-1 text-sm text-slate-500">Average learner scores by topic</p>
          {chartData.length ? (
            <div className="mt-4 h-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 40 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="topicName" angle={-16} textAnchor="end" interval={0} height={60} tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} />
                  <Tooltip formatter={(value) => `${Number(value).toFixed(1)}%`} />
                  <Legend verticalAlign="top" height={34} />
                  <Bar dataKey="averageMasteryPct" name="Average mastery" fill="#176b5b" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="averageTargetPct" name="Average target" fill="#e8a34b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No cohort data" message="Learner mastery will appear after tests are completed." />}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
          <h2 className="font-extrabold">Biggest cohort gaps</h2>
          <p className="mt-1 text-sm text-slate-500">Topics ordered by average gap to target</p>
          {biggestGaps.length ? (
            <ol className="mt-5 space-y-4">
              {biggestGaps.map((topic, index) => (
                <li key={topic.topicName} className="flex items-center gap-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-xs font-black text-amber-700">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="truncate font-bold">{topic.topicName}</span>
                      <span className="font-extrabold">{Math.round(topic.averageGap * 100)}%</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.min(100, topic.averageGap * 100)}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {topic.learnersAttempted} learner{topic.learnersAttempted === 1 ? '' : 's'} attempted
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          ) : <EmptyState title="No cohort gaps" message="Cohort gap data will appear when learner mastery is available." />}
        </section>
      </div>

      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-extrabold">Question performance</h2>
          <p className="mt-1 text-xs text-slate-500">Select a column heading to sort.</p>
        </div>
        {sortedStats.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  {columns.map(([field, label]) => (
                    <SortableHeader key={field} field={field} label={label} sort={sort} onSort={sortBy} />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedStats.map((item) => {
                  const tooHardOrWrong = item.accuracy !== null && item.accuracy < 0.3;
                  return (
                    <tr key={item.questionId} className={tooHardOrWrong ? 'bg-rose-50/60' : ''}>
                      <td className="px-5 py-4 whitespace-nowrap">{item.topicName || '—'}</td>
                      <td className="max-w-[440px] px-5 py-4"><p className="line-clamp-2 font-semibold">{item.stem}</p></td>
                      <td className="px-5 py-4">{item.attempts}</td>
                      <td className="px-5 py-4">
                        {item.accuracy === null ? (
                          <span className="text-slate-400">No attempts</span>
                        ) : (
                          <span className={`font-bold ${tooHardOrWrong ? 'text-rose-700' : 'text-slate-700'}`}>
                            {Math.round(item.accuracy * 100)}%
                            {tooHardOrWrong && <span className="ml-2 inline-block rounded-full bg-rose-100 px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide">Too hard or wrong</span>}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4">{Math.round(item.avgTimeMs)} ms</td>
                      <td className="px-5 py-4">{item.mostChosenWrongIndex === null ? '—' : `Option ${String.fromCharCode(65 + item.mostChosenWrongIndex)}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="p-5"><EmptyState title="No question statistics" message="Approved question statistics will appear here." /></div>}
      </section>
    </div>
  );
}
