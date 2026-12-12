import { Lock, LogOut } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { clearAuth, getAuth } from '../lib/api';
import { Logo, btnLime, btnSoft, line } from './brand';
import { Toaster } from './ui';

export function SyntheticBanner() {
  return (
    <div className="bg-fir px-4 py-1.5 text-center text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-sulu/90">
      Synthetic data · demo only · not real listings
    </div>
  );
}

const ADMIN_LINKS: [string, string][] = [
  ['/admin', 'Cards'],
  ['/admin/share', 'QR & links'],
  ['/admin/setup', 'Setup'],
];

function navClass({ isActive }: { isActive: boolean }) {
  return `h-10 px-4 rounded-full flex items-center whitespace-nowrap transition-colors ${isActive ? 'bg-sulu text-fir' : 'text-fir hover:bg-fir/8'}`;
}

export function SiteHeader() {
  const loc = useLocation();
  const nav = useNavigate();
  const admin = !!getAuth();
  const hashLink = (hash: string) => ({ pathname: '/', hash });
  return (
    <>
      <SyntheticBanner />
      <header className="header-edge sticky top-0 z-30 bg-white">
        <div className="scroll-progress absolute inset-x-0 bottom-0 h-[3px] bg-sulu" aria-hidden="true" />
        <div className="mx-auto flex h-[4.5rem] max-w-[80rem] items-center justify-between gap-4 px-5 lg:px-10">
          <div className="flex min-w-0 items-center gap-6">
            <Link to="/" aria-label="Parakh home" className="shrink-0">
              <Logo />
            </Link>
            <nav className={`hidden items-center gap-1 text-[0.95rem] font-semibold ${admin ? 'lg:flex' : 'md:flex'}`}>
              <NavLink to="/" end className={({ isActive }) => navClass({ isActive: isActive && !loc.hash })}>
                Home
              </NavLink>
              <NavLink to="/shop" className={navClass}>
                Shop
              </NavLink>
              <NavLink to="/download-probe" className={navClass}>
                Download Probe
              </NavLink>
              <Link to={hashLink('#how')} className={navClass({ isActive: false })}>
                How it works
              </Link>
              {admin && (
                <>
                  <span className="mx-2 h-6 w-px bg-ink/15" aria-hidden />
                  {ADMIN_LINKS.map(([to, label], i) => (
                    <NavLink key={to} to={to} end={to === '/admin'} className={(s) => `drop-in ${navClass(s)}`} style={{ animationDelay: `${i * 60}ms` }}>
                      {label}
                    </NavLink>
                  ))}
                </>
              )}
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {admin ? (
              <button
                type="button"
                className={btnSoft}
                onClick={() => {
                  clearAuth();
                  nav('/');
                }}
              >
                <LogOut size={16} strokeWidth={2} /> Log out
              </button>
            ) : (
              <>
                <Link to="/admin" className={btnSoft}>
                  <Lock size={15} strokeWidth={2} /> Admin
                </Link>
                <Link to="/shop" className={`${btnLime} hidden h-10 px-5 text-[0.95rem] sm:inline-flex`}>
                  Browse laptops
                </Link>
              </>
            )}
          </div>
        </div>
        {/* Phones: the same links in a row that scrolls sideways */}
        <nav className={`no-scrollbar flex gap-1 overflow-x-auto border-t px-5 py-2 text-sm font-semibold ${admin ? 'lg:hidden' : 'md:hidden'} ${line}`}>
          <NavLink to="/" end className={navClass}>
            Home
          </NavLink>
          <NavLink to="/shop" className={navClass}>
            Shop
          </NavLink>
          <NavLink to="/download-probe" className={navClass}>
            Download Probe
          </NavLink>
          {admin &&
            ADMIN_LINKS.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/admin'} className={navClass}>
                {label}
              </NavLink>
            ))}
        </nav>
      </header>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className={`mx-auto mt-8 w-full max-w-[80rem] border-t px-5 py-10 lg:px-10 ${line}`}>
      <div className="flex flex-wrap items-center justify-between gap-6">
        <Logo size="sm" />
        <div className="flex gap-6 text-sm font-semibold text-fir">
          <Link to="/shop" className="hover:underline underline-offset-4">
            Shop
          </Link>
          <Link to={{ pathname: '/', hash: '#how' }} className="hover:underline underline-offset-4">
            How it works
          </Link>
          <Link to="/admin" className="hover:underline underline-offset-4">
            Admin
          </Link>
        </div>
      </div>
      <p className="mt-6 max-w-[40rem] text-sm text-faint">
        AI-assisted visual check, confirmed by the shop. All data on this site is synthetic (demo).
      </p>
    </footer>
  );
}

export function PublicLayout() {
  const loc = useLocation();
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <SiteHeader />
      <main key={loc.pathname} className="fade-in flex-1">
        <Outlet />
      </main>
      <SiteFooter />
      <Toaster />
    </div>
  );
}

export function AdminLayout() {
  const loc = useLocation();
  return (
    <div className="min-h-screen bg-[#fafaf8]">
      <SiteHeader />
      <main key={loc.pathname} className="fade-in mx-auto max-w-[80rem] px-5 py-8 lg:px-10">
        <Outlet />
      </main>
      <Toaster />
    </div>
  );
}
