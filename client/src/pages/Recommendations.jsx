import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { getErrorMessage } from '../api';
import PageHeading from '../components/PageHeading';
import Modal from '../components/Modal';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';

export default function Recommendations() {
  const [steps, setSteps] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [reading, setReading] = useState(null);
  const [readingError, setReadingError] = useState('');
  const [readingLoading, setReadingLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get('/me/recommendations')
      .then(({ data }) => { if (active) setSteps(data); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function openModule(module) {
    if (module.type === 'link') {
      window.open(module.url, '_blank', 'noopener,noreferrer');
      return;
    }

    setReading(null);
    setReadingError('');
    setReadingLoading(true);
    try {
      const { data } = await api.get(`/chunks/${module.chunkId}`);
      setReading(data);
    } catch (requestError) {
      setReadingError(getErrorMessage(requestError));
    } finally {
      setReadingLoading(false);
    }
  }

  if (loading) return <LoadingState label="Building your learning path…" />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((value) => value + 1)} />;

  return (
    <div className="page-enter">
      <PageHeading
        eyebrow="Personalized learning"
        title="Your learning path"
        description="Work through prerequisites first, then strengthen each skill with focused reading."
        action={
          <button onClick={() => navigate('/test?phase=retest')} className="rounded-xl bg-brand px-4 py-3 text-sm font-bold text-white shadow-soft hover:bg-emerald-800">
            Take a retest
          </button>
        }
      />

      {steps?.length ? (
        <div className="space-y-5">
          {steps.map((step) => (
            <section key={step.topicId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
              <div className="flex flex-col gap-4 border-b border-slate-100 bg-white px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
                <div className="flex items-start gap-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-sm font-black text-brand">{String(step.step).padStart(2, '0')}</span>
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wide text-brand">Step {step.step}</p>
                    <h2 className="mt-1 text-xl font-black">{step.topicName}</h2>
                    <p className="mt-1 text-sm text-slate-500">{step.reason}</p>
                  </div>
                </div>
                <span className="w-fit rounded-full bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">{Math.round(step.gap * 100)}% skill gap</span>
              </div>
              <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-7 xl:grid-cols-3">
                {step.modules.map((module, index) => (
                  <article key={`${module.type}-${module.chunkId || module.url}-${index}`} className="flex flex-col rounded-xl border border-slate-200 p-4 transition hover:border-emerald-300 hover:shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">{module.type}</span>
                      <span className="text-xs font-semibold text-slate-400">{module.minutes} min</span>
                    </div>
                    <h3 className="mt-4 flex-1 text-sm font-extrabold leading-5">{module.title}</h3>
                    <button onClick={() => openModule(module)} className="mt-4 text-left text-xs font-extrabold text-brand hover:underline">
                      {module.type === 'link' ? 'Open resource ↗' : 'Read module →'}
                    </button>
                  </article>
                ))}
                {!step.modules?.length && <p className="text-sm text-slate-500">No learning modules are available for this topic yet.</p>}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <EmptyState title="No gaps found" message="No weak topics need a recommendation right now. Take a retest when you’re ready." />
      )}

      <div className="mt-6 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-5 text-sm leading-6 text-emerald-900">
        <strong>Need a refresher?</strong> Return to your <Link to="/" className="font-bold underline">overview</Link> to see mastery and recent test history.
      </div>

      {(reading || readingLoading || readingError) && (
        <Modal title={reading?.heading || 'Learning module'} onClose={() => { setReading(null); setReadingError(''); setReadingLoading(false); }}>
          {readingLoading ? (
            <LoadingState label="Loading module…" />
          ) : readingError ? (
            <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700" role="alert">{readingError}</div>
          ) : (
            <>
              <p className="mb-4 text-xs font-bold uppercase tracking-wide text-brand">{reading.topicName} · {reading.wordCount} words</p>
              <div className="whitespace-pre-wrap text-sm leading-7 text-slate-700">{reading.text}</div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
