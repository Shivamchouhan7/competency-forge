import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { getErrorMessage } from '../api';
import { useAuth } from '../AuthContext';
import Modal from '../components/Modal';
import PageHeading from '../components/PageHeading';
import { EmptyState, ErrorState, LoadingState } from '../components/PageState';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ROLE_META = {
  admin: {
    label: 'Admin',
    badgeClass: 'bg-ink text-white ring-ink',
    summary: 'Full administrative access to upload curriculum PDFs, review generated questions, and monitor cohort analytics.',
    workspacePath: '/admin/dashboard',
    workspaceLabel: 'Open Admin Dashboard',
    permissions: [
      'Upload and replace learning material PDFs',
      'Approve, edit, or reject questions in the review queue',
      'Inspect cohort mastery gaps and question performance'
    ]
  },
  learner: {
    label: 'Learner',
    badgeClass: 'bg-emerald-50 text-brand ring-emerald-200',
    summary: 'Standard learner access to diagnostic assessments, adaptive learning paths, retests, and personal progress tracking.',
    workspacePath: '/dashboard',
    workspaceLabel: 'Open Learner Dashboard',
    permissions: [
      'Take diagnostic and targeted retest assessments',
      'View personalized topic gaps and learning recommendations',
      'Track score progression and attempt history'
    ]
  }
};

function formatJobRole(jobRole) {
  if (!jobRole || jobRole === 'default') return 'Standard';
  return jobRole
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatMemberDate(dateValue) {
  if (!dateValue) return '—';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function UserAvatarIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-8 w-8"
      aria-hidden="true"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 text-slate-400"
      aria-hidden="true"
    >
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </svg>
  );
}

function LogOutIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" x2="9" y1="12" y2="12" />
    </svg>
  );
}

function RoleBadge({ role }) {
  const meta = ROLE_META[role] || {
    label: role ? `${role.charAt(0).toUpperCase()}${role.slice(1)}` : 'Unknown',
    badgeClass: 'bg-slate-100 text-slate-700 ring-slate-200'
  };

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ring-1 ring-inset ${meta.badgeClass}`}>
      <ShieldIcon />
      {meta.label}
    </span>
  );
}

export default function Profile() {
  const navigate = useNavigate();
  const { logout, updateUser } = useAuth();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadCount, setReloadCount] = useState(0);

  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');

    api.get('/users/profile')
      .then(({ data }) => {
        if (!active) return;
        setProfile(data);
        setNameInput(data.name || '');
        setEmailInput(data.email || '');
        updateUser({
          id: data.id,
          name: data.name,
          email: data.email,
          role: data.role,
          jobRole: data.jobRole
        });
      })
      .catch((requestError) => {
        if (!active) return;
        setLoadError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadCount, updateUser]);

  if (loading) return <LoadingState label="Loading your profile…" />;
  if (loadError) {
    return (
      <ErrorState
        message={loadError}
        onRetry={() => setReloadCount((count) => count + 1)}
      />
    );
  }
  if (!profile) {
    return (
      <EmptyState
        title="Profile unavailable"
        message="We couldn't find an active user record for this session."
      />
    );
  }

  const roleMeta = ROLE_META[profile.role] || ROLE_META.learner;

  function startEditing() {
    setNameInput(profile.name || '');
    setEmailInput(profile.email || '');
    setFormError('');
    setSuccessMessage('');
    setEditing(true);
  }

  function cancelEditing() {
    setNameInput(profile.name || '');
    setEmailInput(profile.email || '');
    setFormError('');
    setEditing(false);
  }

  async function handleSave(event) {
    event.preventDefault();
    const trimmedName = nameInput.trim();
    const normalizedEmail = emailInput.trim().toLowerCase();

    if (!trimmedName) {
      setFormError('Full name cannot be empty.');
      return;
    }
    if (trimmedName.length > 100) {
      setFormError('Full name must be 100 characters or fewer.');
      return;
    }
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }

    setSaving(true);
    setFormError('');
    setSuccessMessage('');

    try {
      const { data } = await api.put('/users/profile', {
        name: trimmedName,
        email: normalizedEmail
      });

      setProfile(data);
      setNameInput(data.name || '');
      setEmailInput(data.email || '');
      updateUser({
        id: data.id,
        name: data.name,
        email: data.email,
        role: data.role,
        jobRole: data.jobRole
      });
      setEditing(false);
      setSuccessMessage('Your profile has been updated.');
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  function confirmLogout() {
    setLogoutModalOpen(false);
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="page-enter mx-auto max-w-4xl space-y-6">
      <PageHeading
        eyebrow="Account settings"
        title="Your profile"
        description="Manage your account details, review your assigned role, and control your active session."
        action={
          <Link
            to={roleMeta.workspacePath}
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-ink shadow-sm transition hover:border-brand hover:text-brand"
          >
            {roleMeta.workspaceLabel}
          </Link>
        }
      />

      {successMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm font-semibold text-emerald-800"
        >
          <span>{successMessage}</span>
          <button
            type="button"
            onClick={() => setSuccessMessage('')}
            className="text-xs font-extrabold uppercase tracking-wide text-emerald-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* A. Profile Information & C. Edit Profile */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-brand ring-1 ring-emerald-200">
              <UserAvatarIcon />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="truncate text-xl font-black tracking-tight text-ink">
                  {profile.name}
                </h2>
                <RoleBadge role={profile.role} />
              </div>
              <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-slate-500">
                <MailIcon />
                <span className="truncate">{profile.email}</span>
              </p>
            </div>
          </div>

          {!editing && (
            <button
              type="button"
              onClick={startEditing}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white shadow-soft transition hover:bg-emerald-800"
            >
              <PencilIcon />
              Edit Profile
            </button>
          )}
        </div>

        {editing ? (
          <form onSubmit={handleSave} noValidate className="mt-6 space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-slate-700">Full name</span>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(event) => {
                    setNameInput(event.target.value);
                    if (formError) setFormError('');
                  }}
                  disabled={saving}
                  maxLength={100}
                  placeholder="Enter your full name"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-emerald-100 disabled:bg-slate-50"
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-bold text-slate-700">Email address</span>
                <input
                  type="email"
                  value={emailInput}
                  onChange={(event) => {
                    setEmailInput(event.target.value);
                    if (formError) setFormError('');
                  }}
                  disabled={saving}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-emerald-100 disabled:bg-slate-50"
                />
              </label>
            </div>

            {formError && (
              <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                {formError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white shadow-soft transition hover:bg-emerald-800"
              >
                {saving && (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                )}
                {saving ? 'Saving changes…' : 'Save changes'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={cancelEditing}
                className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <dl className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="text-xs font-extrabold uppercase tracking-wider text-slate-400">Full name</dt>
              <dd className="mt-1.5 text-sm font-bold text-ink">{profile.name}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="text-xs font-extrabold uppercase tracking-wider text-slate-400">Email address</dt>
              <dd className="mt-1.5 break-all text-sm font-bold text-ink">{profile.email}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                {profile.role === 'learner' ? 'Track' : 'Member since'}
              </dt>
              <dd className="mt-1.5 text-sm font-bold text-ink">
                {profile.role === 'learner'
                  ? formatJobRole(profile.jobRole)
                  : formatMemberDate(profile.createdAt)}
              </dd>
            </div>
          </dl>
        )}
      </section>

      {/* B. Role Information */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-7">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-brand">Role & permissions</p>
            <h2 className="mt-1 text-lg font-extrabold text-ink">Account authorization</h2>
          </div>
          <RoleBadge role={profile.role} />
        </div>

        <p className="mt-3 text-sm leading-6 text-slate-600">{roleMeta.summary}</p>

        <ul className="mt-4 grid gap-2.5 sm:grid-cols-3">
          {roleMeta.permissions.map((permission) => (
            <li key={permission} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs font-semibold leading-5 text-slate-700">
              {permission}
            </li>
          ))}
        </ul>

        <p className="mt-4 text-xs text-slate-400">
          Your account role is verified by the server and cannot be changed from this page.
        </p>
      </section>

      {/* D. Logout */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-rose-200/80 bg-white p-5 shadow-soft sm:flex-row sm:items-center sm:p-7">
        <div>
          <h2 className="text-base font-extrabold text-ink">Sign out of your session</h2>
          <p className="mt-1 text-sm text-slate-500">
            End your current session and clear saved authentication credentials on this device.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setLogoutModalOpen(true)}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-5 py-3 text-sm font-extrabold text-rose-700 transition hover:bg-rose-100"
        >
          <LogOutIcon />
          Logout
        </button>
      </section>

      {logoutModalOpen && (
        <Modal title="Confirm sign out" onClose={() => setLogoutModalOpen(false)}>
          <p className="text-sm leading-6 text-slate-600">
            Are you sure you want to log out of CompetencyForge? You will need to sign in again to access your workspace.
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => setLogoutModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmLogout}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700"
            >
              <LogOutIcon />
              Yes, log out
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
