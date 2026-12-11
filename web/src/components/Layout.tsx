import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { clearAuth } from '../lib/api';
import { Toaster } from './ui';

export function SyntheticBanner() {
  return (
    <div className="bg-zinc-900 px-4 py-1.5 text-center text-[11px] font-medium tracking-wide text-zinc-300">
      SYNTHETIC DATA — demo only · Sample shop, not real listings
    </div>
  );
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#0a0a0a" />
        <path d="M9 16.5l4.5 4.5L23 11.5" fill="none" stroke="#34d399" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Parakh
    </span>
  );
}

export function PublicLayout() {
  return (
    <div className="min-h-screen">
      <SyntheticBanner />
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/">
            <Logo />
          </Link>
          <span className="text-xs text-zinc-500">Verified used laptops</span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-10 pt-4 text-xs text-zinc-400">
        <p>AI-assisted visual check, confirmed by the shopkeeper. Not tested: water damage, internal repairs.</p>
        <p className="mt-1">
          All data on this site is synthetic (demo). <Link to="/admin" className="underline">Shop login</Link>
        </p>
      </footer>
      <Toaster />
    </div>
  );
}

export function AdminLayout() {
  const nav = useNavigate();
  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-1.5 text-sm ${isActive ? 'bg-zinc-100 font-medium text-zinc-900' : 'text-zinc-600 hover:text-zinc-900'}`;
  return (
    <div className="min-h-screen">
      <SyntheticBanner />
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5">
          <Link to="/admin" className="flex items-center gap-2">
            <Logo />
            <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-500">Admin</span>
          </Link>
          <nav className="flex items-center gap-1 overflow-x-auto">
            <NavLink to="/admin" end className={link}>
              Cards
            </NavLink>
            <NavLink to="/admin/share" className={link}>
              QR & links
            </NavLink>
            <NavLink to="/admin/setup" className={link}>
              Setup
            </NavLink>
            <button
              className="rounded-lg px-3 py-1.5 text-sm text-zinc-500 hover:text-zinc-900"
              onClick={() => {
                clearAuth();
                nav('/admin/login');
              }}
            >
              Log out
            </button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
      <Toaster />
    </div>
  );
}
