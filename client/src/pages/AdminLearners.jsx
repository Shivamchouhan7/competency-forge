import { useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api';
import PageHeading from '../components/PageHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';

const jobRoles = [
  { value: 'field-officer', label: 'Field officer' },
  { value: 'analyst', label: 'Analyst' },
  { value: 'default', label: 'Default' }
];
const DEFAULT_JOB_ROLE = 'field-officer';

export default function AdminLearners() {
  const [learners, setLearners] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [account, setAccount] = useState(null);
  const [copyMessage, setCopyMessage] = useState('');
  const [copyError, setCopyError] = useState('');
  const [deletingLearnerId, setDeletingLearnerId] = useState(null);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    api.get('/admin/learners')
      .then(({ data }) => {
        if (!Array.isArray(data)) {
          throw new Error('The server returned an invalid learner list.');
        }
        if (active) setLearners(data);
      })
      .catch((requestError) => {
        if (active) setLoadError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [reload]);

  async function handleSubmit(event) {
    event.preventDefault();
    setCreating(true);
    setCreateError('');
    setCopyMessage('');
    setCopyError('');
    try {
      const { data } = await api.post('/admin/users', {
        name,
        email,
        jobRole: DEFAULT_JOB_ROLE
      });
      if (typeof data?.temporaryPassword !== 'string' || !data.id) {
        throw new Error('The account was created, but the temporary password was not returned.');
      }
      setAccount(data);
      setName('');
      setEmail('');
      setReload((value) => value + 1);
    } catch (requestError) {
      setCreateError(getErrorMessage(requestError));
    } finally {
      setCreating(false);
    }
  }

  async function copyTemporaryPassword() {
    setCopyMessage('');
    setCopyError('');
    try {
      await navigator.clipboard.writeText(account.temporaryPassword);
      setCopyMessage('Copied. Save it now; it will not be shown again.');
    } catch {
      setCopyError('Could not access the clipboard. Select and copy the password manually.');
    }
  }

  async function deleteLearner(learner) {
    const confirmed = window.confirm(
      `Permanently delete ${learner.name} and their account, test history, and progress? This cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingLearnerId(learner.id);
    setDeleteError('');
    try {
      await api.delete(`/admin/users/${learner.id}`);
      if (account?.id === learner.id) setAccount(null);
      setReload((value) => value + 1);
    } catch (requestError) {
      setDeleteError(getErrorMessage(requestError));
    } finally {
      setDeletingLearnerId(null);
    }
  }

  return (
    <div className="page-enter">
      <PageHeading
        eyebrow="Admin workspace"
        title="Learners"
        description="Create learner accounts and review learners assigned to your cohort."
      />

      <div className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
          <h2 className="text-lg font-extrabold">Create learner account</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            A temporary password will be generated. The learner will set a new password at first sign-in.
          </p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <label className="block">
              <span className="mb-2 block text-sm font-bold text-slate-700">Name</span>
              <input
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-emerald-100"
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-bold text-slate-700">Email</span>
              <input
                required
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-emerald-100"
              />
            </label>
            {createError && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{createError}</p>}
            <button
              type="submit"
              disabled={creating}
              className="w-full rounded-xl bg-brand px-4 py-3.5 text-sm font-extrabold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creating ? 'Creating learner…' : 'Create'}
            </button>
          </form>

          {account && (
            <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-800">Temporary password</p>
              <p className="mt-1 text-sm text-emerald-900">For {account.name} · {account.email}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <code className="rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-lg font-bold tracking-wider text-ink">
                  {account.temporaryPassword}
                </code>
                <button
                  type="button"
                  onClick={copyTemporaryPassword}
                  className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-900"
                >
                  Copy password
                </button>
              </div>
              <p role="alert" className="mt-4 text-sm font-semibold text-amber-900">
                Copy and share it now. This temporary password will not be shown again after you leave this page or create another account.
              </p>
              {copyMessage && <p role="status" className="mt-2 text-sm text-emerald-800">{copyMessage}</p>}
              {copyError && <p role="alert" className="mt-2 text-sm text-rose-700">{copyError}</p>}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
          <div className="mb-5">
            <h2 className="text-lg font-extrabold">Your learners</h2>
            <p className="mt-1 text-sm text-slate-500">Learners assigned to your coordinator account.</p>
          </div>
          {deleteError && <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{deleteError}</p>}
          {loading ? (
            <LoadingState label="Loading your learners…" />
          ) : loadError ? (
            <ErrorState message={loadError} onRetry={() => setReload((value) => value + 1)} />
          ) : learners?.length ? (
            <div className="space-y-4">
              {learners.map((learner) => (
                <article key={learner.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-extrabold">{learner.name}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
                        {jobRoles.find((role) => role.value === learner.jobRole)?.label || learner.jobRole}
                      </span>
                      <button
                        type="button"
                        aria-label={`Delete ${learner.name}`}
                        disabled={deletingLearnerId !== null}
                        onClick={() => deleteLearner(learner)}
                        className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {deletingLearnerId === learner.id ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {(learner.masterySummary || []).map((topic) => (
                      <div key={topic.topicName} className="flex justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                        <span className="text-slate-600">{topic.topicName}</span>
                        <span className="font-extrabold text-ink">{Math.round(topic.mastery * 100)}%</span>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title="No learners yet" message="Learners you create will appear here." />
          )}
        </section>
      </div>
    </div>
  );
}
