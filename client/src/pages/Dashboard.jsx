import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip
} from 'recharts';
import api, { getErrorMessage } from '../api';
import { useAuth } from '../AuthContext';
import PageHeading from '../components/PageHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';

const percent = (value) => `${Math.round(value * 100)}%`;

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      api.get('/me/gaps'),
      api.get('/me/recommendations'),
      api.get('/me/history')
    ])
      .then(([gaps, recommendations, history]) => {
        if (active) setData({ gaps: gaps.data, recommendations: recommendations.data, history: history.data });
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [reload]);

  if (loading) return <LoadingState label="Loading your learning overview…" />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((value) => value + 1)} />;

  const gaps = data?.gaps || [];
  const weak = gaps.filter((topic) => topic.gap > 0.05);
  const chartData = gaps.map((topic) => ({
    topicName: topic.topicName,
    Mastery: Math.round(topic.mastery * 100),
    Target: Math.round(topic.target * 100)
  }));
  const nextStep = data?.recommendations?.[0];
  const history = data?.history || [];

  return (
    <div className="page-enter">
      <PageHeading
        eyebrow="Learner overview"
        title={`Good to see you, ${user?.name?.split(' ')[0] || 'learner'}.`}
        description="A clear view of your current mastery and the next step in your learning path."
        action={
          <Link to={weak.length ? '/test?phase=retest' : '/test?phase=diagnostic'} className="rounded-xl bg-brand px-4 py-3 text-sm font-bold text-white shadow-soft transition hover:bg-emerald-800">
            {weak.length ? 'Take a retest' : 'Start diagnostic'}
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Topics assessed" value={gaps.filter((topic) => topic.attempts > 0).length} note="Across the statistics curriculum" />
        <StatCard label="Topics to strengthen" value={weak.length} note="Based on your current target" accent="amber" />
        <StatCard label="Current mastery" value={gaps.length ? percent(gaps.reduce((sum, topic) => sum + topic.mastery, 0) / gaps.length) : '—'} note="Average across all topics" accent="blue" />
        <StatCard label="Tests completed" value={history.length} note="Diagnostic and retest attempts" accent="rose" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.25fr_0.75fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
          <div className="mb-3 flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-ink">Mastery vs target</p>
              <p className="mt-1 text-xs text-slate-500">Your topic scores compared with your role targets</p>
            </div>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-brand">Live progress</span>
          </div>
          {chartData.length ? (
            <div className="h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={chartData} outerRadius="72%">
                  <PolarGrid stroke="#e2e8f0" />
                  <PolarAngleAxis dataKey="topicName" tick={{ fill: '#64748b', fontSize: 11 }} />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <Tooltip formatter={(value) => `${value}%`} />
                  <Radar name="Mastery" dataKey="Mastery" stroke="#176b5b" fill="#176b5b" fillOpacity={0.28} />
                  <Radar name="Target" dataKey="Target" stroke="#e8a34b" fill="#e8a34b" fillOpacity={0.08} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="No topics available" message="Topic data will appear when it is available." />}
          <div className="flex flex-wrap gap-5 border-t border-slate-100 pt-4 text-xs font-semibold text-slate-500">
            <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-brand" />Mastery</span>
            <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-accent" />Target</span>
          </div>
        </section>

        <div className="space-y-6">
          <section className="rounded-2xl bg-ink p-6 text-white shadow-soft">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-emerald-300">Your next module</p>
            {nextStep ? (
              <>
                <h2 className="mt-4 text-xl font-black">{nextStep.modules?.[0]?.title || nextStep.topicName}</h2>
                <p className="mt-2 text-sm text-slate-300">{nextStep.reason}</p>
                <p className="mt-4 text-xs text-slate-400">{nextStep.modules?.[0]?.minutes ?? 0} min · {nextStep.topicName}</p>
                <Link to="/recommendations" className="mt-6 inline-flex rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-ink hover:bg-emerald-50">
                  Open learning path
                </Link>
              </>
            ) : (
              <p className="mt-4 text-sm leading-6 text-slate-300">You’re on track across all topics. Take a diagnostic or retest whenever you’re ready.</p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-extrabold">Focus areas</h2>
              <Link to="/recommendations" className="text-xs font-bold text-brand hover:underline">View path</Link>
            </div>
            {weak.length ? (
              <ul className="space-y-3">
                {weak.map((topic) => (
                  <li key={topic.topicId} className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold">{topic.topicName}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-500">{Math.round(topic.gap * 100)}% gap</span>
                      <StatusBadge status={topic.status} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-500">No current skill gaps. Keep your momentum going.</p>}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
            <h2 className="mb-4 font-extrabold">Recent tests</h2>
            {history.length ? (
              <ul className="space-y-3">
                {history.slice(0, 3).map((test) => (
                  <li key={test.testId} className="flex items-center justify-between gap-3 text-sm">
                    <span className="capitalize text-slate-600">{test.phase} test</span>
                    <span className="font-bold">{test.correct}/{test.total} <span className="text-slate-400">· {Math.round(test.scorePct)}%</span></span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-500">Your completed tests will appear here.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
