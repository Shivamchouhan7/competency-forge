import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';

export default function AppShell() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />
      <main className="mx-auto max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-[1440px] px-4 pb-6 text-xs text-slate-400 sm:px-7">
        CompetencyForge · Adaptive learning for public service
      </footer>
    </div>
  );
}
