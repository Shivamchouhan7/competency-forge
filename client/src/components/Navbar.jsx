import { NavLink } from 'react-router-dom';
import { useAuth } from '../AuthContext';

const learnerLinks = [
  ['/dashboard', 'Dashboard'],
  ['/test', 'Take Test'],
  ['/results', 'Results'],
  ['/recommendations', 'Recommendations'],
  ['/progress', 'Progress']
];

const adminLinks = [
  ['/admin/upload', 'Upload'],
  ['/admin/review', 'Review Queue'],
  ['/admin/dashboard', 'Admin Dashboard'],
  ['/admin/learners', 'Learners']
];

export default function Navbar() {
  const { user } = useAuth();
  const links = user?.role === 'admin' ? adminLinks : learnerLinks;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-5 px-4 py-3 sm:px-7">
        <NavLink to={user?.role === 'admin' ? '/admin/upload' : '/dashboard'} className="flex shrink-0 items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-sm font-black text-white">CF</span>
          <span>
            <span className="block text-sm font-extrabold tracking-tight">CompetencyForge</span>
            <span className="hidden text-[11px] text-slate-500 sm:block">MoSPI learning workspace</span>
          </span>
        </NavLink>

        <nav className="flex flex-1 items-center justify-center gap-1 overflow-x-auto">
          {links.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition ${
                  isActive ? 'bg-emerald-50 text-brand' : 'text-slate-500 hover:bg-slate-100 hover:text-ink'
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <NavLink
            to="/profile"
            aria-label="Profile"
            title="View profile"
            className={({ isActive }) =>
              `group flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition ${
                isActive
                  ? 'bg-emerald-50 text-brand ring-1 ring-emerald-200'
                  : 'text-ink hover:bg-slate-100'
              }`
            }
          >
            <div className="hidden text-right sm:block">
              <p className="max-w-36 truncate text-sm font-bold">{user?.name}</p>
              <p className="text-[11px] capitalize text-slate-500">{user?.role}</p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-50 text-brand ring-1 ring-emerald-200/80 transition group-hover:bg-emerald-100">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </span>
          </NavLink>
        </div>
      </div>
    </header>
  );
}
