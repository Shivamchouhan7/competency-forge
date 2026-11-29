import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api, { getErrorMessage } from '../api';
import PageHeading from '../components/PageHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';
import StatusBadge from '../components/StatusBadge';

export default function Results() {
  const navigate = useNavigate();
  const [gaps, setGaps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get('/me/gaps')
      .then(({ data }) => { if (active) setGaps(data); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  if (loading) return <LoadingState label="Loading your results…" />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((value) => value + 1)} />;

  const chartRows = gaps.map((topic) => ({
    topicName: topic.topicName,
    Mastery: topic.mastery * 100,
    Target: topic.target * 100
  }));

  return (
    <div className="page-enter">
      <PageHeading
        eyebrow="Your progress"
        title="Results"
        description="Compare your mastery with the target for each topic and see where to focus next."
        action={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => navigate('/recommendations')} className="rounded-xl border border-brand px-4 py-3 text-sm font-bold text-brand hover:bg-emerald-50">
              See recommendations
            </button>
            <button onClick={() => navigate('/test?phase=diagnostic')} className="rounded-xl bg-brand px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800">
              Take diagnostic
            </button>
          </div>
        }
      />

      {gaps.length ? (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
            <h2 className="font-extrabold">Mastery vs target by topic</h2>
            <p className="mt-1 text-sm text-slate-500">Scores shown as percentages</p>
            <div className="mt-4 h-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartRows} margin={{ top: 10, right: 12, left: -15, bottom: 36 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="topicName" angle={-16} textAnchor="end" interval={0} height={60} tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tickFormatter={(value) => `${value}%`} />
                  <Tooltip formatter={(value) => `${Number(value).toFixed(1)}%`} />
                  <Legend verticalAlign="top" height={34} />
                  <Bar dataKey="Mastery" name="Mastery" fill="#176b5b" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="Target" name="Target" fill="#e8a34b" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Topic</th>
                    <th className="px-5 py-3">Score %</th>
                    <th className="px-5 py-3">Target %</th>
                    <th className="px-5 py-3">Gap %</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gaps.map((topic) => (
                    <tr key={topic.topicId}>
                      <td className="px-5 py-4 font-bold">{topic.topicName}</td>
                      <td className="px-5 py-4 font-bold">{(topic.mastery * 100).toFixed(1)}%</td>
                      <td className="px-5 py-4">{(topic.target * 100).toFixed(1)}%</td>
                      <td className="px-5 py-4">{(topic.gap * 100).toFixed(1)}%</td>
                      <td className="px-5 py-4"><StatusBadge status={topic.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <EmptyState title="No results yet" message="Topic mastery and targets will appear here after your progress is available." />
      )}
    </div>
  );
}
