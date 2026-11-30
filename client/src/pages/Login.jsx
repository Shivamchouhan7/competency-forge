import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import api, { getErrorMessage } from '../api';
import { LoadingState } from '../components/PageState';

export default function Login() {
  const { user, loading, login, updateUser } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fillDemo = (demoEmail) => {
    setEmail(demoEmail);
    setPassword('demo123');
    setError('');
  };

  if (loading) {
    return <LoadingState label="Checking your session…" />;
  }
  if (user && !user.mustChangePassword) {
    return <Navigate to={user.role === 'admin' ? '/admin/upload' : '/dashboard'} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await login(email, password);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    if (newPassword.length < 8) {
      setError('Your new password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await api.post('/auth/change-password', {
        currentPassword: password,
        newPassword
      });
      updateUser({ mustChangePassword: false });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden overflow-hidden bg-ink px-12 py-14 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full border border-white/10" />
        <div className="absolute -bottom-48 -left-20 h-[30rem] w-[30rem] rounded-full border border-white/10" />
        <div className="relative z-10 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-500 text-sm font-black">CF</span>
          <span className="text-lg font-extrabold">CompetencyForge</span>
        </div>
        <div className="relative z-10 max-w-xl">
          <p className="mb-5 text-xs font-extrabold uppercase tracking-[0.22em] text-emerald-300">Learn with purpose</p>
          <h1 className="text-5xl font-black leading-[1.08] tracking-tight">
            Stronger skills.<br />Better public service.
          </h1>
          <p className="mt-6 max-w-md text-base leading-7 text-slate-300">
            A focused learning path for students , built around your strengths and skill gaps.
          </p>
        </div>
        <p className="relative z-10 text-xs text-slate-400">CompetencyForge</p>
      </section>

      <section className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-sm font-black text-white">CF</span>
              <span className="text-lg font-extrabold">CompetencyForge</span>
            </div>
          </div>
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-brand">
            {user?.mustChangePassword ? 'First sign-in' : 'Welcome back'}
          </p>
          <h2 className="mt-3 text-3xl font-black tracking-tight">
            {user?.mustChangePassword ? 'Change your password' : 'Sign in to your account'}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {user?.mustChangePassword
              ? 'Set a new password to continue to your learning workspace.'
              : 'Continue your learning journey and see what to focus on next.'}
          </p>

          {user?.mustChangePassword ? (
            <form onSubmit={handleChangePassword} className="mt-8 space-y-5">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
                You must choose a new password before continuing. Your temporary password will no longer work after this change.
              </div>
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-slate-700">Current temporary password</span>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your current password"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-slate-700">New password</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-slate-700">Confirm new password</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter your new password"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-emerald-100"
                />
              </label>
              {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-brand px-4 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-emerald-900/10 transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Updating password…' : 'Change password and continue'}
              </button>
            </form>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="mt-8 space-y-5">
                <label className="block">
                  <span className="mb-2 block text-sm font-bold text-slate-700">Email address</span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-emerald-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-bold text-slate-700">Password</span>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-emerald-100"
                  />
                </label>
                {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-brand px-4 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-emerald-900/10 transition hover:bg-emerald-800"
                >
                  {submitting ? 'Signing in…' : 'Sign in'}
                </button>
              </form>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => fillDemo('learner2@demo.com')}
                  className="rounded-xl border border-slate-200 px-3 py-3 text-xs font-bold text-slate-600 transition hover:border-brand hover:text-brand"
                >
                  Fill learner demo
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('admin@demo.com')}
                  className="rounded-xl border border-slate-200 px-3 py-3 text-xs font-bold text-slate-600 transition hover:border-brand hover:text-brand"
                >
                  Fill admin demo
                </button>
              </div>
            </>
          )}

          <p className="mt-8 text-center text-xs text-slate-400">Secure access for administrators and learners</p>
        </div>
      </section>
    </main>
  );
}
